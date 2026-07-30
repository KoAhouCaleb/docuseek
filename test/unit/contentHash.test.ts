import { describe, expect, it } from 'vitest';
import { hashContent } from '../../src/hashing/contentHash';

describe('hashContent', () => {
  it('is stable for identical input', () => {
    expect(hashContent('same docstring')).toBe(hashContent('same docstring'));
  });

  it('differs when the docstring changes', () => {
    expect(hashContent('a')).not.toBe(hashContent('b'));
  });

  it('differs when the signature changes but the docstring does not', () => {
    expect(hashContent('doc', 'def foo(a)')).not.toBe(hashContent('doc', 'def foo(a, b)'));
  });

  it('is unaffected by signature when signature is omitted both times', () => {
    expect(hashContent('doc')).toBe(hashContent('doc'));
  });
});
