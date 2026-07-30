import * as vscode from 'vscode';

let channel: vscode.OutputChannel | undefined;

export function initLogger(context: vscode.ExtensionContext): void {
  channel = vscode.window.createOutputChannel('DocuSeek');
  context.subscriptions.push(channel);
}

export const logger = {
  info(message: string): void {
    channel?.appendLine(`[info] ${message}`);
  },
  warn(message: string): void {
    channel?.appendLine(`[warn] ${message}`);
  },
  error(message: string, err?: unknown): void {
    const suffix = err instanceof Error ? ` ${err.stack ?? err.message}` : err !== undefined ? ` ${String(err)}` : '';
    channel?.appendLine(`[error] ${message}${suffix}`);
  },
};
