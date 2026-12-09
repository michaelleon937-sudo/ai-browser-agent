import { describe, expect, it } from 'vitest';
import { isValidTaskId } from '../../browser/tenant-context.js';

describe('task ID validation', () => {
  it('accepts nanoid identifiers that begin with a hyphen or underscore', () => {
    expect(isValidTaskId('-JBvLnM71o0E-e2qdE-IXHW8G8G')).toBe(true);
    expect(isValidTaskId('_task-1')).toBe(true);
  });

  it('continues to reject path separators and whitespace', () => {
    expect(isValidTaskId('../escape')).toBe(false);
    expect(isValidTaskId('bad task')).toBe(false);
    expect(isValidTaskId('')).toBe(false);
  });
});
