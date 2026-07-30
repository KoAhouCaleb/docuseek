export class RagflowApiError extends Error {
  constructor(
    public readonly operation: string,
    public readonly statusCode: number | undefined,
    public readonly raw: unknown,
  ) {
    super(`RAGFlow API call '${operation}' failed${statusCode ? ` (HTTP ${statusCode})` : ''}`);
    this.name = 'RagflowApiError';
  }
}
