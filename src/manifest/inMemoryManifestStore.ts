import type { ManifestStore } from './manifestStore';
import type { EntityRecord } from './types';

/** Pure in-memory ManifestStore used for unit tests that shouldn't depend on native SQLite bindings. */
export class InMemoryManifestStore implements ManifestStore {
  private readonly byKey = new Map<string, EntityRecord>();
  private readonly fileDocuments = new Map<string, string>();

  getByKey(key: string): EntityRecord | undefined {
    return this.byKey.get(key);
  }

  getAllForFile(filePath: string): EntityRecord[] {
    return [...this.byKey.values()].filter((r) => r.filePath === filePath);
  }

  getByChunkId(chunkId: string): EntityRecord | undefined {
    return [...this.byKey.values()].find((r) => r.ragflowChunkId === chunkId);
  }

  upsert(record: EntityRecord): void {
    this.byKey.set(record.key, { ...record });
  }

  delete(key: string): void {
    this.byKey.delete(key);
  }

  deleteAllForFile(filePath: string): void {
    for (const record of this.getAllForFile(filePath)) {
      this.byKey.delete(record.key);
    }
  }

  getFileDocumentId(filePath: string): string | undefined {
    return this.fileDocuments.get(filePath);
  }

  setFileDocumentId(filePath: string, documentId: string): void {
    this.fileDocuments.set(filePath, documentId);
  }

  close(): void {
    // no-op
  }
}
