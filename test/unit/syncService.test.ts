import { describe, expect, it } from 'vitest';
import { InMemoryMockRagflowClient } from '../../src/ragflow/mockClient';
import { InMemoryManifestStore } from '../../src/manifest/inMemoryManifestStore';
import { Semaphore } from '../../src/sync/semaphore';
import { SyncService, type PreparedEntity } from '../../src/sync/syncService';
import { TryUpdateFirstStrategy, DeleteRecreateStrategy } from '../../src/sync/updateStrategy';

function entity(overrides: Partial<PreparedEntity> = {}): PreparedEntity {
  return {
    qualifiedName: 'foo',
    kind: 'function',
    docstring: 'Does foo things.',
    codeSnapshot: 'def foo(): pass',
    startLine: 0,
    endLine: 0,
    ...overrides,
  };
}

function makeService(client = new InMemoryMockRagflowClient()) {
  const manifest = new InMemoryManifestStore();
  const service = new SyncService(client, manifest, new TryUpdateFirstStrategy(), new Semaphore(4));
  return { client, manifest, service };
}

describe('SyncService.syncFile', () => {
  it('creates a chunk for a new entity and writes the manifest', async () => {
    const { client, manifest, service } = makeService();
    const result = await service.syncFile('a.py', 'dataset-1', [entity()]);

    expect(result.errors).toHaveLength(0);
    const record = manifest.getByKey('a.py::foo');
    expect(record).toBeDefined();
    expect(client.chunks.get(record!.ragflowChunkId)?.content).toBe('Does foo things.');
  });

  it('skips entities whose docstring hash is unchanged', async () => {
    const { client, service } = makeService();
    await service.syncFile('a.py', 'dataset-1', [entity()]);
    const chunkCountBefore = client.chunks.size;

    await service.syncFile('a.py', 'dataset-1', [entity()]);
    expect(client.chunks.size).toBe(chunkCountBefore);
  });

  it('updates the chunk when the docstring changes', async () => {
    const { client, manifest, service } = makeService();
    await service.syncFile('a.py', 'dataset-1', [entity()]);
    const before = manifest.getByKey('a.py::foo')!;

    await service.syncFile('a.py', 'dataset-1', [entity({ docstring: 'Now does bar things.' })]);
    const after = manifest.getByKey('a.py::foo')!;

    expect(after.docstringHash).not.toBe(before.docstringHash);
    expect(client.chunks.get(after.ragflowChunkId)?.content).toBe('Now does bar things.');
  });

  it('deletes chunks for entities no longer present', async () => {
    const { client, manifest, service } = makeService();
    await service.syncFile('a.py', 'dataset-1', [entity(), entity({ qualifiedName: 'bar' })]);
    expect(manifest.getAllForFile('a.py')).toHaveLength(2);

    await service.syncFile('a.py', 'dataset-1', [entity()]);
    expect(manifest.getAllForFile('a.py')).toHaveLength(1);
    expect(manifest.getByKey('a.py::bar')).toBeUndefined();
    expect(client.chunks.size).toBe(1);
  });

  it('skips indexing entities with an empty docstring (treated as absent)', async () => {
    const { manifest, service } = makeService();
    await service.syncFile('a.py', 'dataset-1', [entity({ docstring: '   ' })]);
    expect(manifest.getAllForFile('a.py')).toHaveLength(0);
  });

  it('removing a previously-documented entity (docstring cleared) deletes its chunk', async () => {
    const { manifest, service } = makeService();
    await service.syncFile('a.py', 'dataset-1', [entity()]);
    expect(manifest.getAllForFile('a.py')).toHaveLength(1);

    await service.syncFile('a.py', 'dataset-1', [entity({ docstring: '' })]);
    expect(manifest.getAllForFile('a.py')).toHaveLength(0);
  });

  it('leaves the manifest untouched and reports an error when a RAGFlow call fails', async () => {
    const { client, manifest, service } = makeService();
    client.failNextCall = 'addChunk';

    const result = await service.syncFile('a.py', 'dataset-1', [entity()]);

    expect(result.errors).toHaveLength(1);
    expect(manifest.getByKey('a.py::foo')).toBeUndefined();
  });

  it('a later successful run recovers after a prior failure (retry semantics)', async () => {
    const { client, manifest, service } = makeService();
    client.failNextCall = 'addChunk';
    await service.syncFile('a.py', 'dataset-1', [entity()]);
    expect(manifest.getByKey('a.py::foo')).toBeUndefined();

    const result = await service.syncFile('a.py', 'dataset-1', [entity()]);
    expect(result.errors).toHaveLength(0);
    expect(manifest.getByKey('a.py::foo')).toBeDefined();
  });

  it('reuses a single RAGFlow document per file across multiple entities', async () => {
    const { client, manifest, service } = makeService();
    await service.syncFile('a.py', 'dataset-1', [entity(), entity({ qualifiedName: 'bar' })]);
    const records = manifest.getAllForFile('a.py');
    expect(new Set(records.map((r) => r.ragflowDocumentId)).size).toBe(1);
    expect(client.documents.size).toBe(1);
  });

  it('DeleteRecreateStrategy issues delete+add and assigns a new chunk id on update', async () => {
    const manifest = new InMemoryManifestStore();
    const client = new InMemoryMockRagflowClient();
    const service = new SyncService(client, manifest, new DeleteRecreateStrategy(), new Semaphore(4));

    await service.syncFile('a.py', 'dataset-1', [entity()]);
    const before = manifest.getByKey('a.py::foo')!;

    await service.syncFile('a.py', 'dataset-1', [entity({ docstring: 'changed' })]);
    const after = manifest.getByKey('a.py::foo')!;

    expect(after.ragflowChunkId).not.toBe(before.ragflowChunkId);
    expect(client.chunks.has(before.ragflowChunkId)).toBe(false);
    expect(client.chunks.get(after.ragflowChunkId)?.content).toBe('changed');
  });
});

describe('SyncService.removeFile', () => {
  it('deletes every chunk and manifest row for a removed file', async () => {
    const { client, manifest, service } = makeService();
    await service.syncFile('a.py', 'dataset-1', [entity(), entity({ qualifiedName: 'bar' })]);

    const result = await service.removeFile('a.py');
    expect(result.errors).toHaveLength(0);
    expect(manifest.getAllForFile('a.py')).toHaveLength(0);
    expect(client.chunks.size).toBe(0);
  });
});
