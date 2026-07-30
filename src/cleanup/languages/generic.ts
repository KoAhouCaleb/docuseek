import type { CleanupStep } from '../types';

/**
 * Generic steps applied to every language, including Python. No per-language tuning here —
 * languages other than Python only ever get these steps (plus their own trivial extraction),
 * per the project decision to keep non-Python cleanup unspecialized.
 */
export const genericMarkdownToPlainText: CleanupStep = {
  id: 'generic.markdownToPlainText',
  languageId: '*',
  defaultEnabled: true,
  run(input) {
    return input
      .replace(/```[a-zA-Z0-9]*\n([\s\S]*?)```/g, '$1') // fenced code blocks -> inner text
      .replace(/`([^`]+)`/g, '$1') // inline code
      .replace(/^#{1,6}\s+/gm, '') // headings
      .replace(/\*\*([^*]+)\*\*/g, '$1') // bold
      .replace(/\*([^*]+)\*/g, '$1'); // italics
  },
};

export const genericTrimWhitespace: CleanupStep = {
  id: 'generic.trimWhitespace',
  languageId: '*',
  defaultEnabled: true,
  run(input) {
    return input
      .split('\n')
      .map((line) => line.trimEnd())
      .join('\n')
      .trim();
  },
};

export const GENERIC_STEPS: CleanupStep[] = [genericMarkdownToPlainText, genericTrimWhitespace];
