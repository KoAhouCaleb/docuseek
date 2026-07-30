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

let counter = 0;
function nextId(prefix: string): string {
  counter += 1;
  return `${prefix}-${counter}`;
}

interface MockDataset {
  id: string;
  name: string;
}

interface MockDocument {
  id: string;
  datasetId: string;
  displayName: string;
}

/**
 * Pure in-memory RagflowClient used for unit tests and for developing the rest of the
 * pipeline before a real RAGFlow instance / HTTP client exists.
 */
export class InMemoryMockRagflowClient implements RagflowClient {
  readonly datasets = new Map<string, MockDataset>();
  readonly documents = new Map<string, MockDocument>();
  readonly chunks = new Map<string, RagflowChunk>();

  /** Test hook: force the next call matching `operation` to throw. */
  failNextCall: string | undefined;

  private maybeFail(operation: string): void {
    if (this.failNextCall === operation) {
      this.failNextCall = undefined;
      throw new RagflowApiError(operation, 500, { simulated: true });
    }
  }

  async createDataset(opts: CreateDatasetOpts): Promise<{ id: string }> {
    this.maybeFail('createDataset');
    const id = nextId('dataset');
    this.datasets.set(id, { id, name: opts.name });
    return { id };
  }

  async deleteDatasets(ids: string[]): Promise<void> {
    this.maybeFail('deleteDatasets');
    for (const id of ids) {
      this.datasets.delete(id);
      for (const [docId, doc] of this.documents) {
        if (doc.datasetId === id) this.documents.delete(docId);
      }
      for (const [chunkId, chunk] of this.chunks) {
        if (chunk.datasetId === id) this.chunks.delete(chunkId);
      }
    }
  }

  async uploadDocument(datasetId: string, opts: UploadDocumentOpts): Promise<{ id: string }> {
    this.maybeFail('uploadDocument');
    const id = nextId('document');
    this.documents.set(id, { id, datasetId, displayName: opts.displayName });
    return { id };
  }

  async addChunk(datasetId: string, documentId: string, opts: AddChunkOpts): Promise<{ id: string }> {
    this.maybeFail('addChunk');
    const id = nextId('chunk');
    this.chunks.set(id, {
      id,
      content: opts.content,
      documentId,
      datasetId,
      importantKeywords: opts.importantKeywords,
    });
    return { id };
  }

  async updateChunk(
    _datasetId: string,
    _documentId: string,
    chunkId: string,
    update: Record<string, unknown>,
  ): Promise<void> {
    this.maybeFail('updateChunk');
    const existing = this.chunks.get(chunkId);
    if (!existing) {
      throw new RagflowApiError('updateChunk', 404, { chunkId });
    }
    if (typeof update.content === 'string') {
      existing.content = update.content;
    }
    if (Array.isArray(update.important_keywords)) {
      existing.importantKeywords = update.important_keywords as string[];
    }
  }

  async deleteChunks(datasetId: string, documentId: string, opts: DeleteChunksOpts): Promise<void> {
    this.maybeFail('deleteChunks');
    if (opts.deleteAll) {
      for (const [id, chunk] of this.chunks) {
        if (chunk.datasetId === datasetId && chunk.documentId === documentId) this.chunks.delete(id);
      }
      return;
    }
    for (const id of opts.chunkIds ?? []) {
      this.chunks.delete(id);
    }
  }

  async retrieve(params: RetrieveParams): Promise<RagflowChunk[]> {
    this.maybeFail('retrieve');
    const question = params.question.toLowerCase();
    return [...this.chunks.values()]
      .filter((chunk) => params.datasetIds.includes(chunk.datasetId))
      .filter((chunk) => !params.documentIds?.length || params.documentIds.includes(chunk.documentId))
      .filter((chunk) => chunk.content.toLowerCase().includes(question))
      .slice(0, params.topK ?? 1024);
  }
}
