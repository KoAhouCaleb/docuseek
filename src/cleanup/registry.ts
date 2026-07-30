import type { CleanupStep } from './types';
import { GENERIC_STEPS } from './languages/generic';
import { PYTHON_STEPS } from './languages/python';

/**
 * Static registration list. Language-specific steps run before the generic '*' steps so that,
 * e.g., Python's signature-fence stripping happens before generic markdown-to-plaintext would
 * otherwise flatten that fence into inline text. Order within this array is the execution order.
 */
export const ALL_STEPS: CleanupStep[] = [...PYTHON_STEPS, ...GENERIC_STEPS];
