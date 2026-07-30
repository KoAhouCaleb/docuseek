import * as vscode from 'vscode';
import type { ExtractedKind } from './types';

export interface FlatSymbol {
  qualifiedName: string;
  kind: ExtractedKind;
  symbol: vscode.DocumentSymbol;
}

function mapKind(kind: vscode.SymbolKind): ExtractedKind | undefined {
  switch (kind) {
    case vscode.SymbolKind.Class:
      return 'class';
    case vscode.SymbolKind.Function:
      return 'function';
    case vscode.SymbolKind.Method:
    case vscode.SymbolKind.Constructor:
      return 'method';
    default:
      return undefined;
  }
}

/**
 * Flattens a hierarchical DocumentSymbol[] tree into class/function/method entries,
 * recursing into class bodies for methods, per spec §3.2 step 3.
 */
export function flattenSymbols(symbols: vscode.DocumentSymbol[]): FlatSymbol[] {
  const out: FlatSymbol[] = [];

  function visit(symbol: vscode.DocumentSymbol, parentQualifiedName: string | undefined): void {
    const kind = mapKind(symbol.kind);
    const qualifiedName = parentQualifiedName ? `${parentQualifiedName}.${symbol.name}` : symbol.name;

    if (kind) {
      out.push({ qualifiedName, kind, symbol });
    }

    if (symbol.kind === vscode.SymbolKind.Class) {
      for (const child of symbol.children) {
        visit(child, qualifiedName);
      }
    } else {
      // Non-class containers (e.g. namespaces/modules some language servers emit) still get
      // recursed into so nested classes/functions aren't missed, but we don't prefix their
      // name onto the qualifiedName chain the way we do for classes.
      for (const child of symbol.children) {
        visit(child, kind ? qualifiedName : parentQualifiedName);
      }
    }
  }

  for (const symbol of symbols) {
    visit(symbol, undefined);
  }

  return out;
}
