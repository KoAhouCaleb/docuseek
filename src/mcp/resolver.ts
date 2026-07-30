import type { ManifestStore } from '../manifest/manifestStore';
import type { RagflowChunk } from '../ragflow/types';

export interface ResolvedSearchResult {
  docstring: string;
  code: string;
  filePath: string;
  startLine: number;
  endLine: number;
  qualifiedName: string;
}

/**
 * Resolves RAGFlow chunk hits to actual code via the manifest (spec §4/§6). The calling LLM
 * never accesses the manifest directly — this is the only place resolution happens before a
 * result is returned from the MCP tool.
 */
export function resolveChunks(manifest: ManifestStore, chunks: RagflowChunk[]): ResolvedSearchResult[] {
  const results: ResolvedSearchResult[] = [];
  for (const chunk of chunks) {
    const record = manifest.getByChunkId(chunk.id);
    if (!record) continue; // stale/foreign chunk id — skip rather than surface a partial result
    results.push({
      docstring: chunk.content,
      code: record.codeSnapshot,
      filePath: record.filePath,
      startLine: record.startLine,
      endLine: record.endLine,
      qualifiedName: record.qualifiedName,
    });
  }
  return results;
}
