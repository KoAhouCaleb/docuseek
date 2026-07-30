import { describe, expect, it } from 'vitest';
import { ConfigurableCleanupPipeline } from '../../src/cleanup/pipeline';
import { ALL_STEPS } from '../../src/cleanup/registry';
import type { CleanupContext } from '../../src/cleanup/types';

const pythonHover = '```python\ndef foo(x: int) -> str\n```\n---\n"""\nDoes foo things with x.\n"""';

function ctx(overrides: Partial<CleanupContext> = {}): CleanupContext {
  return { languageId: 'python', symbolKind: 'function', rawHoverMarkdown: pythonHover, ...overrides };
}

describe('ConfigurableCleanupPipeline', () => {
  it('strips signature boilerplate and isolates the docstring for Python', () => {
    const pipeline = new ConfigurableCleanupPipeline(ALL_STEPS);
    const result = pipeline.run(pythonHover, ctx());
    expect(result).toBe('Does foo things with x.');
  });

  it('leaves raw hover markdown mostly untouched when all Python steps are disabled', () => {
    const pipeline = new ConfigurableCleanupPipeline(ALL_STEPS, {
      'python.stripSignatureBoilerplate': false,
      'python.normalizeDocstringBody': false,
    });
    const result = pipeline.run(pythonHover, ctx());
    // generic steps still run (markdown-to-plaintext, trim) but the python-specific
    // signature-stripping must not have happened.
    expect(result).toContain('def foo(x: int) -> str');
  });

  it('applies only generic steps for a non-Python language', () => {
    const pipeline = new ConfigurableCleanupPipeline(ALL_STEPS);
    const input = '```rust\nfn foo() -> String\n```\n**Does foo things.**';
    const result = pipeline.run(input, ctx({ languageId: 'rust' }));
    expect(result).not.toContain('```');
    expect(result).not.toContain('**');
    expect(result).toContain('fn foo() -> String');
    expect(result).toContain('Does foo things.');
  });

  it('respects per-step enabled overrides independently', () => {
    const onlyStripSignature = new ConfigurableCleanupPipeline(ALL_STEPS, {
      'python.stripSignatureBoilerplate': true,
      'python.normalizeDocstringBody': false,
    });
    const result = onlyStripSignature.run(pythonHover, ctx());
    // signature is gone, but the raw triple-quote docstring body is left un-normalized
    expect(result).not.toContain('def foo');
    expect(result).toContain('"""');
  });
});
