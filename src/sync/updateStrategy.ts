import type { RagflowClient } from '../ragflow/client';

/**
 * Makes RAGFlow's chunk-update re-embedding open question (spec §8/§3.2) a one-line config
 * swap instead of a rearchitecture: whichever strategy is selected, syncService only ever
 * calls `applyDocstringChange`.
 */
export interface UpdateStrategy {
  applyDocstringChange(
    client: RagflowClient,
    datasetId: string,
    documentId: string,
    existingChunkId: string,
    newContent: string,
  ): Promise<{ chunkId: string }>;
}

/** Assumes RAGFlow's chunk PATCH re-embeds content in place. Verify via Test RAGFlow Connection. */
export class TryUpdateFirstStrategy implements UpdateStrategy {
  async applyDocstringChange(
    client: RagflowClient,
    datasetId: string,
    documentId: string,
    existingChunkId: string,
    newContent: string,
  ): Promise<{ chunkId: string }> {
    await client.updateChunk(datasetId, documentId, existingChunkId, { content: newContent });
    return { chunkId: existingChunkId };
  }
}

/** Use if empirical testing shows update() does not re-embed. */
export class DeleteRecreateStrategy implements UpdateStrategy {
  async applyDocstringChange(
    client: RagflowClient,
    datasetId: string,
    documentId: string,
    existingChunkId: string,
    newContent: string,
  ): Promise<{ chunkId: string }> {
    await client.deleteChunks(datasetId, documentId, { chunkIds: [existingChunkId] });
    const { id } = await client.addChunk(datasetId, documentId, { content: newContent });
    return { chunkId: id };
  }
}

export function createUpdateStrategy(kind: 'update' | 'deleteRecreate'): UpdateStrategy {
  return kind === 'deleteRecreate' ? new DeleteRecreateStrategy() : new TryUpdateFirstStrategy();
}
