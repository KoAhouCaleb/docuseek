import type {
  AddChunkOpts,
  CreateDatasetOpts,
  DeleteChunksOpts,
  RagflowChunk,
  RetrieveParams,
  UploadDocumentOpts,
} from './types';

/**
 * The mockable boundary every other module (sync, MCP, test-connection) depends on.
 * Never import HttpRagflowClient or InMemoryMockRagflowClient concretely outside of
 * the composition root (extension.ts) / tests.
 */
export interface RagflowClient {
  createDataset(opts: CreateDatasetOpts): Promise<{ id: string }>;
  deleteDatasets(ids: string[]): Promise<void>;

  uploadDocument(datasetId: string, opts: UploadDocumentOpts): Promise<{ id: string }>;

  addChunk(datasetId: string, documentId: string, opts: AddChunkOpts): Promise<{ id: string }>;
  updateChunk(
    datasetId: string,
    documentId: string,
    chunkId: string,
    update: Record<string, unknown>,
  ): Promise<void>;
  deleteChunks(datasetId: string, documentId: string, opts: DeleteChunksOpts): Promise<void>;

  retrieve(params: RetrieveParams): Promise<RagflowChunk[]>;
}
