import type { CleanupContext, CleanupPipeline, CleanupStep } from './types';

/**
 * Runs the ordered, per-step-toggleable cleanup steps applicable to a given language
 * (its own steps plus every '*' generic step). Steps never read VS Code config themselves —
 * `enabledIds` is computed once from config at activation time and passed in here, keeping
 * this class testable under plain Node with no Extension Development Host.
 */
export class ConfigurableCleanupPipeline implements CleanupPipeline {
  constructor(
    private readonly steps: CleanupStep[],
    private readonly enabledOverrides: Record<string, boolean> = {},
  ) {}

  private isEnabled(step: CleanupStep): boolean {
    return this.enabledOverrides[step.id] ?? step.defaultEnabled;
  }

  run(rawHoverMarkdown: string, ctx: CleanupContext): string {
    let text = rawHoverMarkdown;
    for (const step of this.steps) {
      if (step.languageId !== '*' && step.languageId !== ctx.languageId) continue;
      if (!this.isEnabled(step)) continue;
      text = step.run(text, ctx);
    }
    return text;
  }
}
