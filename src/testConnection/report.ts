export interface TestConnectionStepResult {
  step: string;
  ok: boolean;
  durationMs: number;
  error?: { message: string; raw?: unknown };
  responseSample?: unknown;
}

export interface TestConnectionReport {
  startedAt: number;
  finishedAt: number;
  steps: TestConnectionStepResult[];
  overallOk: boolean;
  tempDatasetId?: string;
  /** Informational only — see reembedCheck note in testConnectionRunner.ts. */
  updateReembedLikely?: boolean;
}

export function formatReportAsMarkdown(report: TestConnectionReport): string {
  const lines: string[] = [];
  lines.push(`# RAGFlow Connection Test — ${report.overallOk ? 'PASSED' : 'FAILED'}`);
  lines.push(`Duration: ${report.finishedAt - report.startedAt}ms`);
  if (report.updateReembedLikely !== undefined) {
    lines.push(
      `Chunk update re-embed check: ${report.updateReembedLikely ? 'update() appears to re-embed' : 'update() does NOT appear to re-embed — consider switching docuseek.ragflow.updateStrategy to "deleteRecreate"'}`,
    );
  }
  lines.push('');
  for (const step of report.steps) {
    lines.push(`- **${step.step}**: ${step.ok ? 'OK' : 'FAILED'} (${step.durationMs}ms)`);
    if (!step.ok && step.error) {
      lines.push(`  - Error: ${step.error.message}`);
    }
  }
  if (report.tempDatasetId) {
    lines.push('');
    lines.push(
      `Warning: temp dataset \`${report.tempDatasetId}\` may not have been cleaned up — delete it manually.`,
    );
  }
  return lines.join('\n');
}
