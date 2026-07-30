import { describe, expect, it } from 'vitest';
import { InMemoryManifestStore } from '../../src/manifest/inMemoryManifestStore';
import type { EntityRecord } from '../../src/manifest/types';

function makeRecord(overrides: Partial<EntityRecord> = {}): EntityRecord {
  return {
    key: 'file.py::foo',
    filePath: 'file.py',
    qualifiedName: 'foo',
    kind: 'function',
    docstringHash: 'hash1',
    ragflowDatasetId: 'dataset1',
    ragflowDocumentId: 'doc1',
    ragflowChunkId: 'chunk1',
    codeSnapshot: 'def foo(): pass',
    startLine: 0,
    endLine: 0,
    updatedAt: Date.now(),
    ...overrides,
  };
}

describe('InMemoryManifestStore', () => {
  it('round-trips upsert/getByKey', () => {
    const store = new InMemoryManifestStore();
    const record = makeRecord();
    store.upsert(record);
    expect(store.getByKey(record.key)).toEqual(record);
  });

  it('getAllForFile only returns records for that file', () => {
    const store = new InMemoryManifestStore();
    store.upsert(makeRecord({ key: 'a.py::foo', filePath: 'a.py' }));
    store.upsert(makeRecord({ key: 'b.py::bar', filePath: 'b.py', qualifiedName: 'bar' }));
    expect(store.getAllForFile('a.py')).toHaveLength(1);
    expect(store.getAllForFile('a.py')[0].key).toBe('a.py::foo');
  });

  it('getByChunkId finds the record with a matching chunk id', () => {
    const store = new InMemoryManifestStore();
    store.upsert(makeRecord({ ragflowChunkId: 'chunk-xyz' }));
    expect(store.getByChunkId('chunk-xyz')?.key).toBe('file.py::foo');
    expect(store.getByChunkId('nonexistent')).toBeUndefined();
  });

  it('delete removes a single record', () => {
    const store = new InMemoryManifestStore();
    store.upsert(makeRecord());
    store.delete('file.py::foo');
    expect(store.getByKey('file.py::foo')).toBeUndefined();
  });

  it('deleteAllForFile removes every record for that file only', () => {
    const store = new InMemoryManifestStore();
    store.upsert(makeRecord({ key: 'a.py::foo', filePath: 'a.py' }));
    store.upsert(makeRecord({ key: 'a.py::bar', filePath: 'a.py', qualifiedName: 'bar' }));
    store.upsert(makeRecord({ key: 'b.py::baz', filePath: 'b.py', qualifiedName: 'baz' }));
    store.deleteAllForFile('a.py');
    expect(store.getAllForFile('a.py')).toHaveLength(0);
    expect(store.getAllForFile('b.py')).toHaveLength(1);
  });

  it('tracks a file document id independently of entities', () => {
    const store = new InMemoryManifestStore();
    expect(store.getFileDocumentId('a.py')).toBeUndefined();
    store.setFileDocumentId('a.py', 'doc-123');
    expect(store.getFileDocumentId('a.py')).toBe('doc-123');
  });
});
