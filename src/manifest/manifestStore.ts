import type { EntityRecord } from './types';

export interface ManifestStore {
  getByKey(key: string): EntityRecord | undefined;
  getAllForFile(filePath: string): EntityRecord[];
  getByChunkId(chunkId: string): EntityRecord | undefined;
  upsert(record: EntityRecord): void;
  delete(key: string): void;
  deleteAllForFile(filePath: string): void;

  /** One RAGFlow document acts as the placeholder container for all of a file's chunks. */
  getFileDocumentId(filePath: string): string | undefined;
  setFileDocumentId(filePath: string, documentId: string): void;

  close(): void;
}
