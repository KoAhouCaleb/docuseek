import * as vscode from 'vscode';
import { HttpRagflowClient } from '../ragflow/httpClient';
import { runConnectionTest } from '../testConnection/testConnectionRunner';
import { writeMcpClientConfig } from './mcpConfigWriter';
import type { SecretStore } from '../config/secrets';
import type { ExternalProjectStore } from '../config/projectConfig';
import type { FileStateManager } from '../pipeline/fileStateManager';
import type { DocuseekSettings } from '../config/schema';
import type { ExtensionToWebviewMessage, WebviewToExtensionMessage, WebviewState } from './messages';
import { logger } from '../util/logger';

export interface ConfigPanelDeps {
  workspaceRoot: string;
  getSettings(): DocuseekSettings;
  updateSetting(key: string, value: unknown): Promise<void>;
  secrets: SecretStore;
  externalProjects: ExternalProjectStore;
  fileStateManager: FileStateManager;
  resyncProject(): void;
  resyncFile(uriString: string): void;
  getMcpStatus(): { running: boolean; port: number };
  restartMcpServer(): Promise<void>;
}

export class ConfigPanel {
  private static current: ConfigPanel | undefined;
  private readonly panel: vscode.WebviewPanel;
  private readonly disposables: vscode.Disposable[] = [];

  static postStatusUpdate(uri: string, status: import('../pipeline/fileState').FileSyncStatus): void {
    ConfigPanel.current?.post({ type: 'syncStatusUpdate', uri, status });
  }

  static createOrShow(context: vscode.ExtensionContext, deps: ConfigPanelDeps): void {
    if (ConfigPanel.current) {
      ConfigPanel.current.panel.reveal();
      return;
    }
    const panel = vscode.window.createWebviewPanel('docuseekConfig', 'DocuSeek Configuration', vscode.ViewColumn.One, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'dist', 'webview')],
    });
    ConfigPanel.current = new ConfigPanel(panel, context, deps);
  }

  private constructor(
    panel: vscode.WebviewPanel,
    private readonly context: vscode.ExtensionContext,
    private readonly deps: ConfigPanelDeps,
  ) {
    this.panel = panel;
    this.panel.webview.html = this.renderHtml();

    this.disposables.push(
      this.panel.webview.onDidReceiveMessage((message: WebviewToExtensionMessage) => {
        this.handleMessage(message).catch((err) => {
          logger.error('Config panel message handling failed', err);
          this.post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
        });
      }),
      this.panel.onDidDispose(() => this.dispose()),
    );
  }

  private post(message: ExtensionToWebviewMessage): void {
    void this.panel.webview.postMessage(message);
  }

  private async buildState(): Promise<WebviewState> {
    const settings = this.deps.getSettings();
    const hasOwnApiKey = Boolean(await this.deps.secrets.getApiKey('self'));
    const mcpStatus = this.deps.getMcpStatus();
    const syncStatuses = [...this.deps.fileStateManager.getAllStatuses()].map(([uri, status]) => ({ uri, status }));
    return {
      settings,
      hasOwnApiKey,
      externalProjects: this.deps.externalProjects.list(),
      syncStatuses,
      mcpStatus,
    };
  }

  private async handleMessage(message: WebviewToExtensionMessage): Promise<void> {
    switch (message.type) {
      case 'ready': {
        this.post({ type: 'state', state: await this.buildState() });
        return;
      }
      case 'saveRagflowConfig': {
        await this.deps.updateSetting('ragflow.baseUrl', message.baseUrl);
        if (message.apiKey) await this.deps.secrets.setApiKey('self', message.apiKey);
        this.post({ type: 'state', state: await this.buildState() });
        return;
      }
      case 'testConnection': {
        const client = new HttpRagflowClient({ baseUrl: message.baseUrl, apiKey: message.apiKey });
        const report = await runConnectionTest(client);
        this.post({ type: 'testConnectionReport', report });
        return;
      }
      case 'saveExternalProject': {
        this.deps.externalProjects.upsert(message.project);
        if (message.apiKey) await this.deps.secrets.setApiKey(message.project.name, message.apiKey);
        this.post({ type: 'state', state: await this.buildState() });
        return;
      }
      case 'removeExternalProject': {
        this.deps.externalProjects.remove(message.name);
        await this.deps.secrets.deleteApiKey(message.name);
        this.post({ type: 'state', state: await this.buildState() });
        return;
      }
      case 'updateSetting': {
        await this.deps.updateSetting(message.key, message.value);
        this.post({ type: 'state', state: await this.buildState() });
        return;
      }
      case 'resyncProject': {
        this.deps.resyncProject();
        return;
      }
      case 'resyncFile': {
        this.deps.resyncFile(message.uri);
        return;
      }
      case 'restartMcpServer': {
        await this.deps.restartMcpServer();
        this.post({ type: 'state', state: await this.buildState() });
        return;
      }
      case 'writeMcpClientConfig': {
        const { port } = this.deps.getMcpStatus();
        const { path } = writeMcpClientConfig(this.deps.workspaceRoot, port);
        vscode.window.showInformationMessage(`DocuSeek: wrote MCP server config to ${path}`);
        return;
      }
      case 'deleteLeftoverTestDataset': {
        // Requires the API key used for the original test; ask the user to re-run Test
        // Connection instead of trying to guess credentials here.
        vscode.window.showWarningMessage(
          `DocuSeek: to delete leftover test dataset ${message.datasetId}, re-run "Test RAGFlow Connection" with the same credentials, or delete it manually in RAGFlow.`,
        );
        return;
      }
    }
  }

  private renderHtml(): string {
    const webview = this.panel.webview;
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview', 'main.js'),
    );
    const styleUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview', 'style.css'),
    );
    const nonce = String(Date.now());
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';" />
  <link rel="stylesheet" href="${styleUri}" />
  <title>DocuSeek Configuration</title>
</head>
<body>
  <div id="root"></div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
  }

  dispose(): void {
    ConfigPanel.current = undefined;
    for (const d of this.disposables) d.dispose();
    this.panel.dispose();
  }
}
