import type { RagflowClient } from '../ragflow/client';
import type { TestConnectionReport, TestConnectionStepResult } from './report';

/**
 * Comprehensive "Test RAGFlow Connection" feature (spec: user decision #3): creates a
 * temporary dataset, exercises every RAGFlow call the extension uses against it, collects
 * per-call pass/fail, then deletes the temp dataset. Reusable as both a dev-time integration
 * test (against InMemoryMockRagflowClient) and an end-user setup/debug tool (against
 * HttpRagflowClient) — same function, same RagflowClient interface either way.
 */
export async function runConnectionTest(client: RagflowClient): Promise<TestConnectionReport> {
  const steps: TestConnectionStepResult[] = [];
  const startedAt = Date.now();

  async function record<T>(name: string, fn: () => Promise<T>): Promise<T | undefined> {
    const stepStart = Date.now();
    try {
      const result = await fn();
      steps.push({ step: name, ok: true, durationMs: Date.now() - stepStart, responseSample: result });
      return result;
    } catch (error) {
      steps.push({
        step: name,
        ok: false,
        durationMs: Date.now() - stepStart,
        error: { message: error instanceof Error ? error.message : String(error), raw: error },
      });
      return undefined;
    }
  }

  const datasetName = `docuseek-test-${Date.now()}`;
  const dataset = await record('createDataset', () => client.createDataset({ name: datasetName }));
  const datasetId = dataset?.id;

  if (!datasetId) {
    return { startedAt, finishedAt: Date.now(), steps, overallOk: false };
  }

  const document = await record('uploadDocument', () =>
    client.uploadDocument(datasetId, { displayName: 'test.txt', blob: Buffer.from('placeholder') }),
  );
  const documentId = document?.id;

  let chunkId: string | undefined;
  let updateReembedLikely: boolean | undefined;

  if (documentId) {
    const chunk = await record('addChunk', () =>
      client.addChunk(datasetId, documentId, { content: 'def foo(): """initial docstring for connection test"""' }),
    );
    chunkId = chunk?.id;

    if (chunkId) {
      await record('updateChunk', () =>
        client.updateChunk(datasetId, documentId, chunkId!, { content: 'updated docstring for connection test' }),
      );

      // Informational-only empirical check for the open question (spec §8): does the update
      // re-embed? Not a hard pass/fail gate — just a signal surfaced in the report.
      const reembedCheck = await record('retrieveAfterUpdate (informational)', () =>
        client.retrieve({ datasetIds: [datasetId], question: 'updated docstring for connection test' }),
      );
      updateReembedLikely = (reembedCheck?.length ?? 0) > 0;

      await record('deleteChunks', () => client.deleteChunks(datasetId, documentId, { chunkIds: [chunkId!] }));
    }

    await record('retrieve', () => client.retrieve({ datasetIds: [datasetId], question: 'connection test' }));
  }

  const deleteResult = await record('deleteDataset', () => client.deleteDatasets([datasetId]));
  const deleteFailed = steps[steps.length - 1]?.step === 'deleteDataset' && !steps[steps.length - 1].ok;
  void deleteResult;

  const overallOk = steps.every((s) => s.ok || s.step.includes('informational'));

  return {
    startedAt,
    finishedAt: Date.now(),
    steps,
    overallOk,
    tempDatasetId: deleteFailed ? datasetId : undefined,
    updateReembedLikely,
  };
}
