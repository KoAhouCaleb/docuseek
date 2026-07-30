import { describe, expect, it } from 'vitest';
import { InMemoryMockRagflowClient } from '../../src/ragflow/mockClient';
import { runConnectionTest } from '../../src/testConnection/testConnectionRunner';

describe('runConnectionTest', () => {
  it('reports every step passing and cleans up the temp dataset on a healthy client', async () => {
    const client = new InMemoryMockRagflowClient();
    const report = await runConnectionTest(client);

    expect(report.overallOk).toBe(true);
    expect(report.tempDatasetId).toBeUndefined();
    const stepNames = report.steps.map((s) => s.step);
    expect(stepNames).toContain('createDataset');
    expect(stepNames).toContain('addChunk');
    expect(stepNames).toContain('updateChunk');
    expect(stepNames).toContain('retrieve');
    expect(stepNames).toContain('deleteDataset');
    expect(client.datasets.size).toBe(0); // temp dataset was cleaned up
  });

  it('continues exercising later steps after an early failure and reports it', async () => {
    const client = new InMemoryMockRagflowClient();
    client.failNextCall = 'addChunk';

    const report = await runConnectionTest(client);

    const addChunkStep = report.steps.find((s) => s.step === 'addChunk');
    expect(addChunkStep?.ok).toBe(false);
    // Later steps should still be attempted/reported even though addChunk failed upstream.
    expect(report.steps.some((s) => s.step === 'deleteDataset')).toBe(true);
    expect(report.overallOk).toBe(false);
  });

  it('aborts immediately if the dataset itself cannot be created', async () => {
    const client = new InMemoryMockRagflowClient();
    client.failNextCall = 'createDataset';

    const report = await runConnectionTest(client);

    expect(report.steps).toHaveLength(1);
    expect(report.steps[0].step).toBe('createDataset');
    expect(report.overallOk).toBe(false);
  });

  it('surfaces tempDatasetId when the final delete step itself fails', async () => {
    const client = new InMemoryMockRagflowClient();
    const originalDeleteDatasets = client.deleteDatasets.bind(client);
    client.deleteDatasets = async () => {
      throw new Error('simulated delete failure');
    };
    void originalDeleteDatasets;

    const report = await runConnectionTest(client);

    expect(report.tempDatasetId).toBeDefined();
  });
});
