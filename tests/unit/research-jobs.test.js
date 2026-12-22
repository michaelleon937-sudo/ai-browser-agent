import { describe, expect, it } from 'vitest';
import { RESEARCH_ALLOWED_TOOLS } from '../../agents/research-jobs.js';

describe('multi-agent research safety contract', () => {
  it('permits public research and analysis only', () => {
    expect(RESEARCH_ALLOWED_TOOLS).toContain('web_search');
    expect(RESEARCH_ALLOWED_TOOLS).toContain('browser_navigate');
    expect(RESEARCH_ALLOWED_TOOLS).toContain('task_complete');
    expect(RESEARCH_ALLOWED_TOOLS).not.toContain('browser_click');
    expect(RESEARCH_ALLOWED_TOOLS).not.toContain('browser_type');
    expect(RESEARCH_ALLOWED_TOOLS).not.toContain('save_prospect');
    expect(RESEARCH_ALLOWED_TOOLS).not.toContain('save_opportunity');
    expect(RESEARCH_ALLOWED_TOOLS).not.toContain('prepare_outreach');
  });
});
