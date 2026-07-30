import * as vscode from 'vscode';
import type { Ignore } from 'ignore';
import { extractSymbols } from '../symbols/extractor';
import type { CleanupPipeline } from '../cleanup/types';
import type { SyncService, PreparedEntity } from '../sync/syncService';
import { isIgnored } from './ignore';
import { logger } from '../util/logger';

export interface PipelineRunnerDeps {
  workspaceRoot: string;
  datasetId: string;
  ignoreMatcher: Ignore;
  cleanupPipeline: CleanupPipeline;
  syncService: SyncService;
}

/**
 * The per-file pipeline body (spec §3.2): confirm not ignored, extract symbols, clean
 * docstrings, hand off to SyncService for diff/create/update/delete against RAGFlow +
 * manifest. Throws if any per-entity RAGFlow call failed, so the caller (FileSyncState) marks
 * the file dirty for retry rather than silently dropping the change.
 */
export async function runPipelineForFile(uri: vscode.Uri, deps: PipelineRunnerDeps): Promise<void> {
  const filePath = uri.fsPath;

  if (isIgnored(deps.ignoreMatcher, deps.workspaceRoot, filePath)) {
    return;
  }

  let document: vscode.TextDocument;
  try {
    document = await vscode.workspace.openTextDocument(uri);
  } catch (err) {
    // File was likely deleted between the change event firing and this run.
    logger.warn(`Could not open ${filePath}, treating as removed: ${String(err)}`);
    const result = await deps.syncService.removeFile(filePath);
    if (result.errors.length > 0) {
      throw new Error(`removeFile had ${result.errors.length} error(s) for ${filePath}`);
    }
    return;
  }

  const extracted = await extractSymbols(document);

  const entities: PreparedEntity[] = extracted.map((symbol) => ({
    qualifiedName: symbol.qualifiedName,
    kind: symbol.kind,
    docstring: deps.cleanupPipeline.run(symbol.rawHoverMarkdown, {
      languageId: symbol.languageId,
      symbolKind: symbol.kind,
      rawHoverMarkdown: symbol.rawHoverMarkdown,
      signature: symbol.signature,
    }),
    signature: symbol.signature,
    codeSnapshot: document.getText(symbol.fullRange),
    startLine: symbol.fullRange.start.line,
    endLine: symbol.fullRange.end.line,
  }));

  const result = await deps.syncService.syncFile(filePath, deps.datasetId, entities);
  if (result.errors.length > 0) {
    logger.error(`syncFile had ${result.errors.length} error(s) for ${filePath}`);
    throw new Error(`syncFile had ${result.errors.length} error(s) for ${filePath}`);
  }
}
