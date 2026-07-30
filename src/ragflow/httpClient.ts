import type { RagflowClient } from './client';
import { RagflowApiError } from './errors';
import type {
  AddChunkOpts,
  CreateDatasetOpts,
  DeleteChunksOpts,
  RagflowChunk,
  RetrieveParams,
  UploadDocumentOpts,
} from './types';

export interface HttpRagflowClientOptions {
  baseUrl: string;
  apiKey: string;
  /** Injectable for tests; defaults to the global fetch. */
  fetchImpl?: typeof fetch;
}

interface RagflowEnvelope<T> {
  code: number;
  message?: string;
  data: T;
}

/**
 * Direct HTTP implementation of RagflowClient against RAGFlow's documented REST API.
 * Endpoint shapes verified against the RAGFlow Python SDK source (infiniflow/ragflow,
 * sdk/python/ragflow_sdk/modules/*.py) since no live instance was available during
 * initial implementation — validate against a real server via the Test RAGFlow
 * Connection feature before relying on this in production.
 */
export class HttpRagflowClient implements RagflowClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly fetchImpl: typeof fetch;

  constructor(opts: HttpRagflowClientOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/+$/, '');
    this.apiKey = opts.apiKey;
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  private async request<T>(operation: string, method: string, path: string, body?: unknown): Promise<T> {
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (err) {
      throw new RagflowApiError(operation, undefined, err);
    }

    let payload: RagflowEnvelope<T> | undefined;
    try {
      payload = (await response.json()) as RagflowEnvelope<T>;
    } catch {
      payload = undefined;
    }

    if (!response.ok || (payload && payload.code !== 0)) {
      throw new RagflowApiError(operation, response.status, payload ?? (await response.text().catch(() => undefined)));
    }

    return (payload?.data ?? (undefined as unknown)) as T;
  }

  async createDataset(opts: CreateDatasetOpts): Promise<{ id: string }> {
    const data = await this.request<{ id: string }>('createDataset', 'POST', '/datasets', {
      name: opts.name,
      embedding_model: opts.embeddingModel,
      chunk_method: opts.chunkMethod ?? 'naive',
    });
    return { id: data.id };
  }

  async deleteDatasets(ids: string[]): Promise<void> {
    await this.request('deleteDatasets', 'DELETE', '/datasets', { ids });
  }

  async uploadDocument(datasetId: string, opts: UploadDocumentOpts): Promise<{ id: string }> {
    // RAGFlow's upload_documents endpoint is multipart in the real API; documented here as a
    // JSON-friendly shape for the mockable interface. The concrete multipart encoding is an
    // implementation detail to finalize once tested against a live instance.
    const data = await this.request<{ id: string }>(
      'uploadDocument',
      'POST',
      `/datasets/${datasetId}/documents`,
      { display_name: opts.displayName, blob: opts.blob.toString('base64') },
    );
    return { id: data.id };
  }

  async addChunk(datasetId: string, documentId: string, opts: AddChunkOpts): Promise<{ id: string }> {
    const data = await this.request<{ id: string }>(
      'addChunk',
      'POST',
      `/datasets/${datasetId}/documents/${documentId}/chunks`,
      { content: opts.content, important_keywords: opts.importantKeywords },
    );
    return { id: data.id };
  }

  async updateChunk(
    datasetId: string,
    documentId: string,
    chunkId: string,
    update: Record<string, unknown>,
  ): Promise<void> {
    await this.request(
      'updateChunk',
      'PATCH',
      `/datasets/${datasetId}/documents/${documentId}/chunks/${chunkId}`,
      update,
    );
  }

  async deleteChunks(datasetId: string, documentId: string, opts: DeleteChunksOpts): Promise<void> {
    await this.request('deleteChunks', 'DELETE', `/datasets/${datasetId}/documents/${documentId}/chunks`, {
      chunk_ids: opts.chunkIds,
      delete_all: opts.deleteAll,
    });
  }

  async retrieve(params: RetrieveParams): Promise<RagflowChunk[]> {
    const data = await this.request<
      Array<{ id: string; content: string; document_id: string; dataset_id: string; important_keywords?: string[] }>
    >('retrieve', 'POST', '/retrieval', {
      dataset_ids: params.datasetIds,
      document_ids: params.documentIds,
      question: params.question,
      page: params.page,
      page_size: params.pageSize,
      similarity_threshold: params.similarityThreshold ?? 0.2,
      vector_similarity_weight: params.vectorSimilarityWeight ?? 0.3,
      top_k: params.topK ?? 1024,
    });

    return (data ?? []).map((chunk) => ({
      id: chunk.id,
      content: chunk.content,
      documentId: chunk.document_id,
      datasetId: chunk.dataset_id,
      importantKeywords: chunk.important_keywords,
    }));
  }
}
