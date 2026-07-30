import type { TestConnectionReport } from '../testConnection/report';
import type { FileSyncStatus } from '../pipeline/fileState';
import type { ExternalProjectConfig } from '../config/projectConfig';
import type { DocuseekSettings } from '../config/schema';

export interface WebviewState {
  settings: DocuseekSettings;
  hasOwnApiKey: boolean;
  externalProjects: ExternalProjectConfig[];
  syncStatuses: Array<{ uri: string; status: FileSyncStatus }>;
  mcpStatus: { running: boolean; port: number };
}

/** Messages sent from the webview to the extension host. */
export type WebviewToExtensionMessage =
  | { type: 'ready' }
  | { type: 'saveRagflowConfig'; baseUrl: string; apiKey?: string }
  | { type: 'testConnection'; baseUrl: string; apiKey: string }
  | { type: 'saveExternalProject'; project: ExternalProjectConfig; apiKey?: string }
  | { type: 'removeExternalProject'; name: string }
  | { type: 'updateSetting'; key: string; value: unknown }
  | { type: 'resyncProject' }
  | { type: 'resyncFile'; uri: string }
  | { type: 'restartMcpServer' }
  | { type: 'writeMcpClientConfig' }
  | { type: 'deleteLeftoverTestDataset'; datasetId: string };

/** Messages sent from the extension host to the webview. */
export type ExtensionToWebviewMessage =
  | { type: 'state'; state: WebviewState }
  | { type: 'testConnectionReport'; report: TestConnectionReport }
  | { type: 'syncStatusUpdate'; uri: string; status: FileSyncStatus }
  | { type: 'error'; message: string };
