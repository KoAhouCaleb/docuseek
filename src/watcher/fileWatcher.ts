import * as vscode from 'vscode';
import type { Ignore } from 'ignore';
import { FileStateManager } from '../pipeline/fileStateManager';
import { isIgnored } from '../pipeline/ignore';
import type { SyncService } from '../sync/syncService';

export interface FileWatcherDeps {
  workspaceRoot: string;
  ignoreMatcher: Ignore;
  fileStateManager: FileStateManager;
  syncService: SyncService;
}

/**
 * Wires real VS Code file-change events to the FileStateManager. Deletes are handled directly
 * (no debounce needed — there's nothing left to extract) rather than going through the
 * debounce/dirty machine, since a deleted file has no "settled" state to wait for.
 */
export function createFileWatcher(context: vscode.ExtensionContext, deps: FileWatcherDeps): vscode.FileSystemWatcher {
  const watcher = vscode.workspace.createFileSystemWatcher('**/*');

  const shouldTrack = (uri: vscode.Uri): boolean => !isIgnored(deps.ignoreMatcher, deps.workspaceRoot, uri.fsPath);

  context.subscriptions.push(
    watcher,
    watcher.onDidCreate((uri) => {
      if (shouldTrack(uri)) deps.fileStateManager.onChange(uri.toString());
    }),
    watcher.onDidChange((uri) => {
      if (shouldTrack(uri)) deps.fileStateManager.onChange(uri.toString());
    }),
    watcher.onDidDelete((uri) => {
      deps.fileStateManager.remove(uri.toString());
      void deps.syncService.removeFile(uri.fsPath);
    }),
  );

  return watcher;
}

/**
 * Full workspace scan on activation: marks every tracked file as needing a pipeline pass, so
 * drift from edits made while VS Code was closed (branch switches, external edits) gets
 * reconciled automatically rather than silently missed.
 */
export async function scanWorkspaceOnActivation(deps: FileWatcherDeps): Promise<void> {
  const uris = await vscode.workspace.findFiles('**/*', undefined);
  for (const uri of uris) {
    if (!isIgnored(deps.ignoreMatcher, deps.workspaceRoot, uri.fsPath)) {
      deps.fileStateManager.onChange(uri.toString());
    }
  }
}
