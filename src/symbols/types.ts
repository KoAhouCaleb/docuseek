import type * as vscode from 'vscode';

export type ExtractedKind = 'class' | 'function' | 'method';

export interface ExtractedSymbol {
  qualifiedName: string;
  kind: ExtractedKind;
  languageId: string;
  /** Selection range used to query the hover provider (typically the symbol's name range). */
  selectionRange: vscode.Range;
  /** Full range of the symbol, used to resolve the code snapshot. */
  fullRange: vscode.Range;
  rawHoverMarkdown: string;
  signature?: string;
}
