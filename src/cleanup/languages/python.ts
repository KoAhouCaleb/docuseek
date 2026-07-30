import type { CleanupStep } from '../types';

/**
 * Pylance hover markdown typically looks like a fenced ```python signature block, followed
 * by a `---` rule, followed by the actual docstring body. This strips the signature fence
 * and rule entirely so only the docstring remains. Independently toggleable (per project
 * decision) so retrieval quality can be A/B tested with/without this step.
 */
export const pythonStripSignatureBoilerplate: CleanupStep = {
  id: 'python.stripSignatureBoilerplate',
  languageId: 'python',
  defaultEnabled: true,
  run(input) {
    return input
      .replace(/^```python\n[\s\S]*?```\n?/, '')
      .replace(/^---\n?/, '')
      .trim();
  },
};

/**
 * Removes leftover triple-quote artifacts and normalizes indentation on the isolated
 * docstring body. Also independently toggleable.
 */
export const pythonNormalizeDocstringBody: CleanupStep = {
  id: 'python.normalizeDocstringBody',
  languageId: 'python',
  defaultEnabled: true,
  run(input) {
    const withoutQuotes = input.replace(/^"""|"""$/g, '').replace(/^'''|'''$/g, '');
    const lines = withoutQuotes.split('\n');
    const indents = lines.filter((l) => l.trim().length > 0).map((l) => l.match(/^\s*/)?.[0].length ?? 0);
    const minIndent = indents.length > 0 ? Math.min(...indents) : 0;
    return lines.map((l) => l.slice(minIndent)).join('\n').trim();
  },
};

export const PYTHON_STEPS: CleanupStep[] = [pythonStripSignatureBoilerplate, pythonNormalizeDocstringBody];
