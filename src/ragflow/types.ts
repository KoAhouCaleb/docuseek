export interface RagflowChunk {
  id: string;
  content: string;
  documentId: string;
  datasetId: string;
  importantKeywords?: string[];
}

export interface RetrieveParams {
  datasetIds: string[];
  documentIds?: string[];
  question: string;
  page?: number;
  pageSize?: number;
  similarityThreshold?: number;
  vectorSimilarityWeight?: number;
  topK?: number;
}

export interface CreateDatasetOpts {
  name: string;
  embeddingModel?: string;
  chunkMethod?: string;
}

export interface UploadDocumentOpts {
  displayName: string;
  blob: Buffer;
}

export interface AddChunkOpts {
  content: string;
  importantKeywords?: string[];
}

export interface DeleteChunksOpts {
  chunkIds?: string[];
  deleteAll?: boolean;
}
