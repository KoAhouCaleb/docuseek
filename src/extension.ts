import * as vscode from 'vscode';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { initLogger, logger } from './util/logger';
import { readSettings, writeRagflowDatasetId } from './config/schema';
import { createSecretStore } from './config/secrets';
import { ExternalProjectStore } from './config/projectConfig';
import { SqliteManifestStore } from './manifest/sqliteManifestStore';
import { HttpRagflowClient } from './ragflow/httpClient';
import type { RagflowClient } from './ragflow/client';
import { createUpdateStrategy } from './sync/updateStrategy';
import { Semaphore } from './sync/semaphore';
import { SyncService } from './sync/syncService';
import { ConfigurableCleanupPipeline } from './cleanup/pipeline';
import { ALL_STEPS } from './cleanup/registry';
import { buildIgnoreMatcher } from './pipeline/ignore';
import { runPipelineForFile } from './pipeline/runner';
import { FileStateManager } from './pipeline/fileStateManager';
import { createFileWatcher, scanWorkspaceOnActivation } from './watcher/fileWatcher';
import { startMcpServer, type McpServerHandle } from './mcp/server';
import { ConfigPanel } from './webview/configPanel';
import { runConnectionTest } from './testConnection/testConnectionRunner';
import { formatReportAsMarkdown } from './testConnection/report';

/** A client that fails clearly rather than silently, used until real RAGFlow credentials exist. */
class UnconfiguredRagflowClient implements RagflowClient {
  private fail(): never {
    throw new Error(
      'DocuSeek: RAGFlow connection is not configured yet. Open the DocuSeek configuration panel to set a base URL and API key.',
    );
  }
  createDataset(): Promise<{ id: string }> {
    return this.fail();
  }
  deleteDatasets(): Promise<void> {
    return this.fail();
  }
  uploadDocument(): Promise<{ id: string }> {
    return this.fail();
  }
  addChunk(): Promise<{ id: string }> {
    return this.fail();
  }
  updateChunk(): Promise<void> {
    return this.fail();
  }
  deleteChunks(): Promise<void> {
    return this.fail();
  }
  retrieve(): Promise<never[]> {
    return this.fail();
  }
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  initLogger(context);
  logger.info('DocuSeek activating...');

  const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
  if (!workspaceFolder) {
    logger.warn('No workspace folder open — DocuSeek requires an open folder/workspace. Skipping activation.');
    return;
  }
  const workspaceRoot = workspaceFolder.uri.fsPath;

  const storageDir = context.storageUri?.fsPath ?? context.globalStorageUri.fsPath;
  fs.mkdirSync(storageDir, { recursive: true });

  const secrets = createSecretStore(readSettings().secretsBackend, context);
  const externalProjects = new ExternalProjectStore(context.globalStorageUri.fsPath);
  const manifest = new SqliteManifestStore(path.join(storageDir, 'manifest.sqlite'));
  context.subscriptions.push({ dispose: () => manifest.close() });

  let datasetId = readSettings().ragflowDatasetId;

  async function buildOwnClient(): Promise<RagflowClient> {
    const settings = readSettings();
    const apiKey = await secrets.getApiKey('self');
    if (!settings.ragflowBaseUrl || !apiKey) {
      return new UnconfiguredRagflowClient();
    }
    return new HttpRagflowClient({ baseUrl: settings.ragflowBaseUrl, apiKey });
  }

  let ownClient: RagflowClient = await buildOwnClient();

  // Create the per-workspace dataset on first activation if one isn't configured yet.
  if (!datasetId && !(ownClient instanceof UnconfiguredRagflowClient)) {
    try {
      const created = await ownClient.createDataset({ name: `docuseek-${workspaceFolder.name}` });
      datasetId = created.id;
      await writeRagflowDatasetId(datasetId);
      logger.info(`Created RAGFlow dataset ${datasetId} for workspace ${workspaceFolder.name}`);
    } catch (err) {
      logger.error('Failed to auto-create RAGFlow dataset — configure RAGFlow connection first', err);
    }
  }

  const semaphore = new Semaphore(readSettings().maxConcurrentRagflowCalls);
  const syncService = new SyncService(ownClient, manifest, createUpdateStrategy(readSettings().updateStrategy), semaphore);

  const fileStateManager = new FileStateManager(
    readSettings().debounceMs,
    async (uriString) => {
      const settings = readSettings();
      const ignoreMatcher = buildIgnoreMatcher(workspaceRoot, settings.ignoreExtraPatterns);
      const cleanupPipeline = new ConfigurableCleanupPipeline(ALL_STEPS, settings.cleanupStepOverrides);
      await runPipelineForFile(vscode.Uri.parse(uriString), {
        workspaceRoot,
        datasetId,
        ignoreMatcher,
        cleanupPipeline,
        syncService,
      });
    },
    (uriString, status) => ConfigPanel.postStatusUpdate(uriString, status),
  );
  context.subscriptions.push({ dispose: () => fileStateManager.dispose() });

  const initialIgnoreMatcher = buildIgnoreMatcher(workspaceRoot, readSettings().ignoreExtraPatterns);
  createFileWatcher(context, { workspaceRoot, ignoreMatcher: initialIgnoreMatcher, fileStateManager, syncService });
  void scanWorkspaceOnActivation({
    workspaceRoot,
    ignoreMatcher: initialIgnoreMatcher,
    fileStateManager,
    syncService,
  });

  let mcpHandle: McpServerHandle | undefined;
  async function startOrRestartMcpServer(): Promise<void> {
    if (mcpHandle) {
      await mcpHandle.stop();
      mcpHandle = undefined;
    }
    const settings = readSettings();
    if (!settings.mcpAutoStart) return;
    ownClient = await buildOwnClient();
    mcpHandle = await startMcpServer(settings.mcpPort, {
      ownDatasetId: datasetId,
      ownClient,
      ownManifest: manifest,
      externalProjects,
      secrets,
    });
  }
  await startOrRestartMcpServer();
  context.subscriptions.push({
    dispose: () => {
      void mcpHandle?.stop();
    },
  });

  context.subscriptions.push(
    vscode.commands.registerCommand('docuseek.openConfigPanel', () => {
      ConfigPanel.createOrShow(context, {
        workspaceRoot,
        getSettings: readSettings,
        updateSetting: async (key, value) => {
          await vscode.workspace.getConfiguration('docuseek').update(key, value, vscode.ConfigurationTarget.Workspace);
        },
        secrets,
        externalProjects,
        fileStateManager,
        resyncProject: () => {
          void scanWorkspaceOnActivation({
            workspaceRoot,
            ignoreMatcher: buildIgnoreMatcher(workspaceRoot, readSettings().ignoreExtraPatterns),
            fileStateManager,
            syncService,
          });
        },
        resyncFile: (uriString) => fileStateManager.runNow(uriString),
        getMcpStatus: () => ({ running: Boolean(mcpHandle), port: readSettings().mcpPort }),
        restartMcpServer: startOrRestartMcpServer,
      });
    }),

    vscode.commands.registerCommand('docuseek.resyncProject', () => {
      void scanWorkspaceOnActivation({
        workspaceRoot,
        ignoreMatcher: buildIgnoreMatcher(workspaceRoot, readSettings().ignoreExtraPatterns),
        fileStateManager,
        syncService,
      });
    }),

    vscode.commands.registerCommand('docuseek.resyncFile', () => {
      const uri = vscode.window.activeTextEditor?.document.uri;
      if (uri) fileStateManager.runNow(uri.toString());
    }),

    vscode.commands.registerCommand('docuseek.restartMcpServer', () => {
      void startOrRestartMcpServer().then(() => vscode.window.showInformationMessage('DocuSeek: MCP server restarted.'));
    }),

    vscode.commands.registerCommand('docuseek.testRagflowConnection', async () => {
      const settings = readSettings();
      const apiKey = await secrets.getApiKey('self');
      if (!settings.ragflowBaseUrl || !apiKey) {
        vscode.window.showErrorMessage('DocuSeek: configure a RAGFlow base URL and API key first (Open Configuration Panel).');
        return;
      }
      const client = new HttpRagflowClient({ baseUrl: settings.ragflowBaseUrl, apiKey });
      const report = await runConnectionTest(client);
      const doc = await vscode.workspace.openTextDocument({ content: formatReportAsMarkdown(report), language: 'markdown' });
      await vscode.window.showTextDocument(doc);
    }),

    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('docuseek')) {
        logger.info('DocuSeek configuration changed.');
      }
    }),
  );

  logger.info('DocuSeek activated.');
}

export function deactivate(): void {
  // Cleanup happens via context.subscriptions disposables registered in activate().
}
