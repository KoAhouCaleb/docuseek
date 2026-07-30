import type { RagflowClient } from '../ragflow/client';
import type { ManifestStore } from '../manifest/manifestStore';
import type { EntityKind } from '../manifest/types';
import { makeEntityKey } from '../util/qualifiedName';
import { hashContent } from '../hashing/contentHash';
import type { Semaphore } from './semaphore';
import type { UpdateStrategy } from './updateStrategy';

export interface PreparedEntity {
  qualifiedName: string;
  kind: EntityKind;
  /** Cleaned docstring text — the only thing embedded (spec §5: chunk content is docstring-only). */
  docstring: string;
  signature?: string;
  codeSnapshot: string;
  startLine: number;
  endLine: number;
}

export interface SyncFileError {
  key: string;
  error: unknown;
}

export interface SyncFileResult {
  errors: SyncFileError[];
}

/**
 * Diffs the current file's extracted entities against the manifest and applies the minimal
 * set of RAGFlow calls (create/update/delete), per spec §3.2 step 6-8. Manifest rows are only
 * written after a successful RAGFlow response for that entity — a failure leaves the existing
 * manifest row (or absence of one) untouched so the caller can mark the file dirty and retry.
 */
export class SyncService {
  constructor(
    private readonly client: RagflowClient,
    private readonly manifest: ManifestStore,
    private readonly updateStrategy: UpdateStrategy,
    private readonly semaphore: Semaphore,
  ) {}

  async syncFile(filePath: string, datasetId: string, entities: PreparedEntity[]): Promise<SyncFileResult> {
    const existing = this.manifest.getAllForFile(filePath);
    const existingByKey = new Map(existing.map((record) => [record.key, record]));

    // Skip indexing entities with no docstring yet (spec §8 decision) — treated as absent.
    const desired = entities.filter((e) => e.docstring.trim().length > 0);
    const desiredByKey = new Map(desired.map((e) => [makeEntityKey(filePath, e.qualifiedName), e]));

    const errors: SyncFileError[] = [];
    let documentId = this.manifest.getFileDocumentId(filePath);

    const ensureDocumentId = async (): Promise<string> => {
      if (documentId) return documentId;
      const created = await this.semaphore.run(() =>
        this.client.uploadDocument(datasetId, { displayName: filePath, blob: Buffer.from('') }),
      );
      documentId = created.id;
      this.manifest.setFileDocumentId(filePath, documentId);
      return documentId;
    };

    for (const [key, entity] of desiredByKey) {
      const record = existingByKey.get(key);
      const docstringHash = hashContent(entity.docstring, entity.signature);

      if (record && record.docstringHash === docstringHash) {
        continue; // unchanged, skip
      }

      try {
        const docId = await ensureDocumentId();
        if (!record) {
          const { id: chunkId } = await this.semaphore.run(() =>
            this.client.addChunk(datasetId, docId, { content: entity.docstring }),
          );
          this.manifest.upsert({
            key,
            filePath,
            qualifiedName: entity.qualifiedName,
            kind: entity.kind,
            docstringHash,
            ragflowDatasetId: datasetId,
            ragflowDocumentId: docId,
            ragflowChunkId: chunkId,
            codeSnapshot: entity.codeSnapshot,
            startLine: entity.startLine,
            endLine: entity.endLine,
            updatedAt: Date.now(),
          });
        } else {
          const { chunkId } = await this.semaphore.run(() =>
            this.updateStrategy.applyDocstringChange(this.client, datasetId, docId, record.ragflowChunkId, entity.docstring),
          );
          this.manifest.upsert({
            ...record,
            docstringHash,
            ragflowChunkId: chunkId,
            codeSnapshot: entity.codeSnapshot,
            startLine: entity.startLine,
            endLine: entity.endLine,
            updatedAt: Date.now(),
          });
        }
      } catch (error) {
        errors.push({ key, error });
      }
    }

    // Entities that existed in the manifest but are no longer present/documented -> delete.
    for (const [key, record] of existingByKey) {
      if (desiredByKey.has(key)) continue;
      try {
        await this.semaphore.run(() =>
          this.client.deleteChunks(datasetId, record.ragflowDocumentId, { chunkIds: [record.ragflowChunkId] }),
        );
        this.manifest.delete(key);
      } catch (error) {
        errors.push({ key, error });
      }
    }

    return { errors };
  }

  /** Deletes every entity for a removed/untracked file, including its manifest rows. */
  async removeFile(filePath: string): Promise<SyncFileResult> {
    const existing = this.manifest.getAllForFile(filePath);
    const errors: SyncFileError[] = [];

    for (const record of existing) {
      try {
        await this.semaphore.run(() =>
          this.client.deleteChunks(record.ragflowDatasetId, record.ragflowDocumentId, {
            chunkIds: [record.ragflowChunkId],
          }),
        );
      } catch (error) {
        errors.push({ key: record.key, error });
      }
    }

    if (errors.length === 0) {
      this.manifest.deleteAllForFile(filePath);
    }

    return { errors };
  }
}
