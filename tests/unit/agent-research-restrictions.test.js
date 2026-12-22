import { describe, expect, it } from 'vitest';
import { filterAllowedActionTools, resolveAgentMaxSteps } from '../../agent/index.js';

describe('research-only agent tool restrictions', () => {
  it('filters action schemas to the explicit read-only allowlist', () => {
    const tools = filterAllowedActionTools(['browser_navigate', 'web_search', 'browser_get_text', 'task_complete']);
    const names = tools.map((tool) => tool.name);
    expect(names).toEqual(['browser_navigate', 'browser_get_text', 'task_complete', 'web_search']);
    expect(names).not.toContain('browser_click');
    expect(names).not.toContain('browser_type');
    expect(names).not.toContain('save_prospect');
    expect(names).not.toContain('prepare_outreach');
  });

  it('honors a bounded per-run step budget', () => {
    expect(resolveAgentMaxSteps(null, 'research target', 8)).toBe(8);
    expect(resolveAgentMaxSteps(null, 'research target', 999)).toBe(200);
  });
});
