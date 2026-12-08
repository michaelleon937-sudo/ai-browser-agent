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

  it('accepts a successful non-browser read tool with a non-empty observation', () => {
    expect(hasCompletionEvidence([{ tool: 'web_search', status: 'success', observation: { results: [{ url: 'https://example.com', title: 'Example' }] } }])).toBe(true);
  });

  it('accepts navigate auto-snapshot evidence and requires readback after browser mutations', () => {
    expect(hasCompletionEvidence([
      { tool: 'browser_navigate', status: 'success', observation: { url: 'https://example.com', title: 'Example' } },
    ])).toBe(false);
    expect(hasCompletionEvidence([
      { tool: 'browser_navigate', status: 'success', observation: {
        url: 'https://example.com', title: 'Example',
        note: 'Auto-snapshot after navigate. Use element refs from this snapshot.',
      } },
    ])).toBe(true);
    expect(hasCompletionEvidence([
      { tool: 'browser_click', status: 'success', observation: { clicked: true } },
    ])).toBe(false);
    expect(hasCompletionEvidence([
      { tool: 'browser_navigate', status: 'success', observation: { url: 'https://example.com' } },
      { tool: 'browser_snapshot', status: 'success', observation: { elements: ['e1'], title: 'Example' } },
    ])).toBe(true);
  });

  it('requires readback after the last browser action, not merely an earlier snapshot', () => {
    expect(hasCompletionEvidence([
      { tool: 'browser_snapshot', status: 'success', observation: { elements: ['e1'] } },
      { tool: 'browser_click', status: 'success', observation: { clicked: true } },
    ])).toBe(false);
    expect(hasCompletionEvidence([
      { tool: 'browser_click', status: 'success', observation: { clicked: true } },
      { tool: 'browser_get_text', status: 'success', observation: { text: 'Saved' } },
    ])).toBe(true);
  });

  it('requires readback even when a successful browser action returned an empty observation', () => {
    expect(hasCompletionEvidence([
      { tool: 'save_prospect', status: 'success', observation: { prospectId: 'p1' } },
      { tool: 'browser_click', status: 'success' },
    ])).toBe(false);
  });

  it('rejects observations explicitly marked unsuccessful', () => {
    expect(hasCompletionEvidence([
      { tool: 'web_search', status: 'success', observation: { ok: false, error: 'provider timeout' } },
    ])).toBe(false);
  });

  it('does not count waits or tab bookkeeping as completion evidence', () => {
    expect(hasCompletionEvidence([
      { tool: 'browser_wait_ms', status: 'success', observation: { waited: 1000 } },
      { tool: 'browser_new_tab', status: 'success', observation: { tabId: 'tab-2' } },
    ])).toBe(false);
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
