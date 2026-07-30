import { describe, expect, it } from 'vitest';
import { InMemoryMockRagflowClient } from '../../src/ragflow/mockClient';
import { DeleteRecreateStrategy, TryUpdateFirstStrategy, createUpdateStrategy } from '../../src/sync/updateStrategy';

describe('TryUpdateFirstStrategy', () => {
  it('calls updateChunk and keeps the same chunk id', async () => {
    const client = new InMemoryMockRagflowClient();
    const { id: datasetId } = await client.createDataset({ name: 'd' });
    const { id: documentId } = await client.uploadDocument(datasetId, { displayName: 'f', blob: Buffer.from('') });
    const { id: chunkId } = await client.addChunk(datasetId, documentId, { content: 'old' });

    const strategy = new TryUpdateFirstStrategy();
    const result = await strategy.applyDocstringChange(client, datasetId, documentId, chunkId, 'new');

    expect(result.chunkId).toBe(chunkId);
    expect(client.chunks.get(chunkId)?.content).toBe('new');
  });
});

describe('DeleteRecreateStrategy', () => {
  it('deletes the old chunk and creates a new one', async () => {
    const client = new InMemoryMockRagflowClient();
    const { id: datasetId } = await client.createDataset({ name: 'd' });
    const { id: documentId } = await client.uploadDocument(datasetId, { displayName: 'f', blob: Buffer.from('') });
    const { id: chunkId } = await client.addChunk(datasetId, documentId, { content: 'old' });

    const strategy = new DeleteRecreateStrategy();
    const result = await strategy.applyDocstringChange(client, datasetId, documentId, chunkId, 'new');

    expect(result.chunkId).not.toBe(chunkId);
    expect(client.chunks.has(chunkId)).toBe(false);
    expect(client.chunks.get(result.chunkId)?.content).toBe('new');
  });
});

describe('createUpdateStrategy', () => {
  it('maps config strings to the correct strategy class', () => {
    expect(createUpdateStrategy('update')).toBeInstanceOf(TryUpdateFirstStrategy);
    expect(createUpdateStrategy('deleteRecreate')).toBeInstanceOf(DeleteRecreateStrategy);
  });
});
