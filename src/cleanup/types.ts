import type { ExtractedKind } from '../symbols/types';

export interface CleanupContext {
  languageId: string;
  symbolKind: ExtractedKind;
  rawHoverMarkdown: string;
  signature?: string;
}

export interface CleanupStep {
  /** Stable id used for config toggling, e.g. "python.stripSignatureBoilerplate". */
  id: string;
  /** Language this step applies to, or '*' to run for every language. */
  languageId: string | '*';
  defaultEnabled: boolean;
  run(input: string, ctx: CleanupContext): string;
}

export interface CleanupPipeline {
  run(rawHoverMarkdown: string, ctx: CleanupContext): string;
}
