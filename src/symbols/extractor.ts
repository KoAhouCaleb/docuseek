import * as vscode from 'vscode';
import { flattenSymbols } from './flatten';
import type { ExtractedSymbol } from './types';

export interface ExtractOptions {
  /** How many times to retry when the symbol provider returns undefined (LS still warming up). */
  maxRetries?: number;
  retryDelayMs?: number;
}

const DEFAULT_MAX_RETRIES = 5;
const DEFAULT_RETRY_DELAY_MS = 500;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function hoverToMarkdown(hovers: vscode.Hover[]): string {
  return hovers
    .flatMap((hover) =>
      hover.contents.map((content) => {
        if (typeof content === 'string') return content;
        if ('value' in content) return content.value;
        return '';
      }),
    )
    .join('\n\n');
}

/**
 * Extracts class/function/method symbols and their hover-rendered docstring markdown from a
 * document. `executeDocumentSymbolProvider` can return undefined when the relevant language
 * server hasn't finished activating yet — indistinguishable from "no provider registered" —
 * so this retries with a short delay rather than treating it as "file has no symbols" (spec §8).
 */
export async function extractSymbols(
  document: vscode.TextDocument,
  opts: ExtractOptions = {},
): Promise<ExtractedSymbol[]> {
  const maxRetries = opts.maxRetries ?? DEFAULT_MAX_RETRIES;
  const retryDelayMs = opts.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;

  let symbols: vscode.DocumentSymbol[] | undefined;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    symbols = await vscode.commands.executeCommand<vscode.DocumentSymbol[] | undefined>(
      'vscode.executeDocumentSymbolProvider',
      document.uri,
    );
    if (symbols !== undefined) break;
    if (attempt < maxRetries) await sleep(retryDelayMs);
  }

  if (!symbols || symbols.length === 0) {
    return [];
  }

  const flat = flattenSymbols(symbols);
  const extracted: ExtractedSymbol[] = [];

  for (const { qualifiedName, kind, symbol } of flat) {
    const hovers = await vscode.commands.executeCommand<vscode.Hover[] | undefined>(
      'vscode.executeHoverProvider',
      document.uri,
      symbol.selectionRange.start,
    );

    extracted.push({
      qualifiedName,
      kind,
      languageId: document.languageId,
      selectionRange: symbol.selectionRange,
      fullRange: symbol.range,
      rawHoverMarkdown: hovers ? hoverToMarkdown(hovers) : '',
      signature: document.getText(symbol.selectionRange),
    });
  }

  return extracted;
}
