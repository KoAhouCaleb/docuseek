import * as vscode from 'vscode';

export interface DocuseekSettings {
  ragflowBaseUrl: string;
  ragflowDatasetId: string;
  updateStrategy: 'update' | 'deleteRecreate';
  secretsBackend: 'plaintext' | 'vscodeSecretStorage';
  debounceMs: number;
  maxConcurrentRagflowCalls: number;
  ignoreExtraPatterns: string[];
  cleanupStepOverrides: Record<string, boolean>;
  mcpPort: number;
  mcpAutoStart: boolean;
}

/** Typed accessor over vscode.workspace.getConfiguration('docuseek'). */
export function readSettings(): DocuseekSettings {
  const config = vscode.workspace.getConfiguration('docuseek');
  return {
    ragflowBaseUrl: config.get<string>('ragflow.baseUrl', ''),
    ragflowDatasetId: config.get<string>('ragflow.datasetId', ''),
    updateStrategy: config.get<'update' | 'deleteRecreate'>('ragflow.updateStrategy', 'update'),
    secretsBackend: config.get<'plaintext' | 'vscodeSecretStorage'>('secrets.backend', 'plaintext'),
    debounceMs: config.get<number>('sync.debounceMs', 1500),
    maxConcurrentRagflowCalls: config.get<number>('sync.maxConcurrentRagflowCalls', 6),
    ignoreExtraPatterns: config.get<string[]>('ignore.extraPatterns', []),
    cleanupStepOverrides: config.get<Record<string, boolean>>('cleanup.steps', {}),
    mcpPort: config.get<number>('mcp.port', 47821),
    mcpAutoStart: config.get<boolean>('mcp.autoStart', true),
  };
}

export async function writeRagflowDatasetId(datasetId: string): Promise<void> {
  await vscode.workspace
    .getConfiguration('docuseek')
    .update('ragflow.datasetId', datasetId, vscode.ConfigurationTarget.Workspace);
}
