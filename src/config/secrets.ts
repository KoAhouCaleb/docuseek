import * as fs from 'node:fs';
import * as path from 'node:path';
import type * as vscode from 'vscode';

/**
 * Abstraction over where RAGFlow API keys live. `scopeId` is "self" for the current
 * workspace's own project, or the external-project name for allow-listed external configs.
 */
export interface SecretStore {
  getApiKey(scopeId: string): Promise<string | undefined>;
  setApiKey(scopeId: string, key: string): Promise<void>;
  deleteApiKey(scopeId: string): Promise<void>;
}

/**
 * DEFAULT (development-time) implementation: stores keys in plaintext JSON under the
 * extension's global storage directory.
 * TODO(secrets): flip the default to VscodeSecretStorageStore once the project matures —
 * plaintext-on-disk is acceptable for now but should not remain the default long-term.
 */
export class PlaintextConfigSecretStore implements SecretStore {
  private readonly filePath: string;

  constructor(storageDir: string) {
    this.filePath = path.join(storageDir, 'secrets.json');
  }

  private readAll(): Record<string, string> {
    try {
      return JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Record<string, string>;
    } catch {
      return {};
    }
  }

  private writeAll(data: Record<string, string>): void {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(this.filePath, JSON.stringify(data, null, 2), 'utf8');
  }

  async getApiKey(scopeId: string): Promise<string | undefined> {
    return this.readAll()[scopeId];
  }

  async setApiKey(scopeId: string, key: string): Promise<void> {
    const all = this.readAll();
    all[scopeId] = key;
    this.writeAll(all);
  }

  async deleteApiKey(scopeId: string): Promise<void> {
    const all = this.readAll();
    delete all[scopeId];
    this.writeAll(all);
  }
}

/** Recommended production implementation, wrapping VS Code's encrypted SecretStorage. */
export class VscodeSecretStorageStore implements SecretStore {
  constructor(private readonly secrets: vscode.SecretStorage) {}

  private key(scopeId: string): string {
    return `docuseek.apiKey.${scopeId}`;
  }

  async getApiKey(scopeId: string): Promise<string | undefined> {
    return this.secrets.get(this.key(scopeId));
  }

  async setApiKey(scopeId: string, key: string): Promise<void> {
    await this.secrets.store(this.key(scopeId), key);
  }

  async deleteApiKey(scopeId: string): Promise<void> {
    await this.secrets.delete(this.key(scopeId));
  }
}

export function createSecretStore(
  backend: 'plaintext' | 'vscodeSecretStorage',
  context: vscode.ExtensionContext,
): SecretStore {
  return backend === 'vscodeSecretStorage'
    ? new VscodeSecretStorageStore(context.secrets)
    : new PlaintextConfigSecretStore(context.globalStorageUri.fsPath);
}
