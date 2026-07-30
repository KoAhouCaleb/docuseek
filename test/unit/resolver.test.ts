import { describe, expect, it } from 'vitest';
import { InMemoryManifestStore } from '../../src/manifest/inMemoryManifestStore';
import { resolveChunks } from '../../src/mcp/resolver';
import type { RagflowChunk } from '../../src/ragflow/types';

describe('resolveChunks', () => {
  it('resolves a RAGFlow chunk hit to its manifest-backed code snapshot', () => {
    const manifest = new InMemoryManifestStore();
    manifest.upsert({
      key: 'a.py::foo',
      filePath: 'a.py',
      qualifiedName: 'foo',
      kind: 'function',
      docstringHash: 'h1',
      ragflowDatasetId: 'd1',
      ragflowDocumentId: 'doc1',
      ragflowChunkId: 'chunk1',
      codeSnapshot: 'def foo():\n    pass',
      startLine: 4,
      endLine: 5,
      updatedAt: Date.now(),
    });

    const chunks: RagflowChunk[] = [{ id: 'chunk1', content: 'Does foo things.', documentId: 'doc1', datasetId: 'd1' }];
    const results = resolveChunks(manifest, chunks);

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      docstring: 'Does foo things.',
      code: 'def foo():\n    pass',
      filePath: 'a.py',
      startLine: 4,
      endLine: 5,
      qualifiedName: 'foo',
    });
  });

  it('skips chunks with no matching manifest record rather than returning a partial result', () => {
    const manifest = new InMemoryManifestStore();
    const chunks: RagflowChunk[] = [{ id: 'stale-chunk', content: 'orphaned', documentId: 'doc1', datasetId: 'd1' }];
    expect(resolveChunks(manifest, chunks)).toHaveLength(0);
  });
});
