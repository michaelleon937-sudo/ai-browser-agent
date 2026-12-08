import { describe, it, expect } from 'vitest';
import { hasCompletionEvidence } from '../../agent/completion-evidence.js';

describe('completion evidence gate', () => {
  it('rejects missing history and empty histories', () => {
    expect(hasCompletionEvidence()).toBe(false);
    expect(hasCompletionEvidence([])).toBe(false);
  });

  it('rejects failed steps and successful steps without observations', () => {
    expect(hasCompletionEvidence([{ tool: 'browser_navigate', status: 'failed', observation: { url: 'https://example.com' } }])).toBe(false);
    expect(hasCompletionEvidence([{ tool: 'browser_navigate', status: 'success' }])).toBe(false);
    expect(hasCompletionEvidence([{ tool: 'browser_navigate', status: 'success', observation: {} }])).toBe(false);
  });

  it('accepts a successful real tool with a non-empty observation', () => {
    expect(hasCompletionEvidence([{ tool: 'browser_navigate', status: 'success', observation: { url: 'https://example.com', title: 'Example' } }])).toBe(true);
  });

  it('does not treat completion or approval control actions as evidence', () => {
    expect(hasCompletionEvidence([
      { tool: 'task_complete', status: 'success', observation: { result: 'done' } },
      { tool: 'request_human_approval', status: 'success', observation: { approved: true } },
    ])).toBe(false);
  });

  it('accepts successful recovery evidence even when an earlier attempt failed', () => {
    expect(hasCompletionEvidence([
      { tool: 'browser_click', status: 'failed', errorMessage: 'stale target' },
      { tool: 'browser_snapshot', status: 'success', observation: { elements: ['e1'] } },
    ])).toBe(true);
  });
});
