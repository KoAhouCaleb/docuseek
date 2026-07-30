import { describe, expect, it } from 'vitest';
import { SqliteManifestStore } from '../../src/manifest/sqliteManifestStore';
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

describe('SqliteManifestStore', () => {
  it('round-trips upsert/getByKey against an in-memory SQLite DB', () => {
    const store = new SqliteManifestStore(':memory:');
    const record = makeRecord();
    store.upsert(record);
    expect(store.getByKey(record.key)).toEqual(record);
    store.close();
  });

  it('upsert updates existing rows on conflict', () => {
    const store = new SqliteManifestStore(':memory:');
    store.upsert(makeRecord({ docstringHash: 'hash1' }));
    store.upsert(makeRecord({ docstringHash: 'hash2' }));
    expect(store.getByKey('file.py::foo')?.docstringHash).toBe('hash2');
    store.close();
  });

  it('getByChunkId and file-document mapping work as in the in-memory store', () => {
    const store = new SqliteManifestStore(':memory:');
    store.upsert(makeRecord({ ragflowChunkId: 'chunk-xyz' }));
    expect(store.getByChunkId('chunk-xyz')?.key).toBe('file.py::foo');
    store.setFileDocumentId('file.py', 'doc-abc');
    expect(store.getFileDocumentId('file.py')).toBe('doc-abc');
    store.close();
  });
});
