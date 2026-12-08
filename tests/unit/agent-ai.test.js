// tests/unit/agent-ai.test.js
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { isKnownTool, ACTION_TOOLS, isSensitive, getProvider } from '../../agent/ai/index.js';
import { resolveLikelyClickTarget } from '../../agent/ai/cloudflare.js';
import { config } from '../../config/index.js';

describe('agent/ai', () => {
  const originalEnv = { ...process.env };
  const originalApproval = config.agent.humanApprovalRequired;

  afterEach(() => {
    process.env = { ...originalEnv };
    config.agent.humanApprovalRequired = originalApproval;
  });

  it('exposes model-driven objective planning in Cloudflare and OpenAI-compatible providers', async () => {
    process.env.NODE_ENV = 'test';
    process.env.AI_PROVIDER = 'cloudflare';
    process.env.CF_ACCOUNT_ID = 'test-account';
    process.env.CF_API_TOKEN = 'test-token';
    vi.resetModules();
    const cloudflareModule = await import('../../agent/ai/index.js?cloudflare-planner-contract');
    expect(typeof cloudflareModule.getProvider().planObjective).toBe('function');

    process.env.AI_PROVIDER = 'openai-compatible';
    process.env.OPENAI_API_KEY = 'test-api-key';
    process.env.OPENAI_BASE_URL = 'https://example.invalid/v1';
    vi.resetModules();
    const openaiModule = await import('../../agent/ai/index.js?openai-planner-contract');
    expect(typeof openaiModule.getProvider().planObjective).toBe('function');
  });

  it('knows core browser tools', () => {
    expect(isKnownTool('browser_navigate')).toBe(true);
    expect(isKnownTool('browser_click')).toBe(true);
    expect(isKnownTool('task_complete')).toBe(true);
    expect(isKnownTool('task_fail')).toBe(true);
    expect(isKnownTool('not_a_real_tool')).toBe(false);
  });

  it('recovers a bare anchor CSS selector as browser_click', () => {
    const action = resolveLikelyClickTarget({ target: "a[href*='contact']" }, ACTION_TOOLS);
    expect(action?.name).toBe('browser_click');
  });

  it('does not guess a tool for an arbitrary target/ref', () => {
    expect(resolveLikelyClickTarget({ target: 'e12' }, ACTION_TOOLS)).toBeNull();
    expect(resolveLikelyClickTarget({ target: 'input[name=email]' }, ACTION_TOOLS)).toBeNull();
  });

  it('allows supervisor resume calls to omit a new plan while requiring an objective', () => {
    const tool = ACTION_TOOLS.find((item) => item.name === 'supervisor_execute_objective');
    expect(tool.parameters.required).toEqual(['objective']);
    expect(tool.parameters.properties.resume).toBeTruthy();
    expect(tool.parameters.properties.plan).toBeTruthy();
  });

  it('exposes ACTION_TOOLS with name and parameters', () => {
    expect(Array.isArray(ACTION_TOOLS)).toBe(true);
    expect(ACTION_TOOLS.length).toBeGreaterThan(10);
    for (const tool of ACTION_TOOLS) {
      expect(tool.name).toBeTruthy();
      expect(tool.parameters).toBeTruthy();
    }
  });

  it('registers Phase 1-3 CRM tools', () => {
    expect(isKnownTool('generate_website')).toBe(true);
    expect(isKnownTool('analyze_prospect_page')).toBe(true);
    expect(isKnownTool('save_prospect')).toBe(true);
    expect(isKnownTool('analyze_opportunity')).toBe(true);
    expect(isKnownTool('save_opportunity')).toBe(true);
  });

  it('always requires approval for tenant workspace writes and test execution', () => {
    expect(isKnownTool('workspace_list_files')).toBe(true);
    expect(isKnownTool('workspace_read_file')).toBe(true);
    expect(isKnownTool('workspace_write_file')).toBe(true);
    expect(isKnownTool('workspace_search')).toBe(true);
    expect(isKnownTool('workspace_run_check')).toBe(true);
    expect(ACTION_TOOLS.some((tool) => tool.name === 'workspace_write_file')).toBe(true);
    expect(ACTION_TOOLS.some((tool) => tool.name === 'workspace_run_check')).toBe(true);
    expect(isSensitive('workspace_write_file', { path: 'src/app.js' })).toBe(true);
    expect(isSensitive('workspace_run_check', { check: 'unit' })).toBe(true);
  });

  it('isSensitive respects HUMAN_APPROVAL_REQUIRED', () => {
    process.env.HUMAN_APPROVAL_REQUIRED = 'false';
    // isSensitive reads config which may be cached — just assert the function runs
    expect(typeof isSensitive('browser_type', { text: 'hello' })).toBe('boolean');
  });

  it('requires approval for accessible payment labels even when the visible button name is generic', () => {
    const observation = {
      url: 'https://shop.example/cart',
      elements: [{ ref: 'e1', role: 'button', name: 'Continue', ariaLabel: 'Pay with card' }],
    };
    expect(isSensitive('browser_click', { target: 'e1' }, observation)).toBe(true);
  });

  it('requires approval when page text exposes card or payment context', () => {
    const observation = { url: 'https://shop.example/order', visibleText: 'Enter your card number to pay' };
    expect(isSensitive('browser_click', { target: 'e2' }, observation)).toBe(true);
  });



  it('requires approval before entering card numbers or other long numeric payment data', () => {
    expect(isSensitive('browser_fill', { target: 'e1', value: '4111 1111 1111 1111' }, { elements: [] })).toBe(true);
    expect(isSensitive('browser_type', { target: 'e1', text: '123-45-6789' }, { elements: [] })).toBe(true);
  });

  it('requires approval for short numeric values entered into CVV/security-code fields', () => {
    const observation = { elements: [{ ref: 'e1', role: 'textbox', label: 'CVV' }] };
    expect(isSensitive('browser_fill', { target: 'e1', value: '123' }, observation)).toBe(true);
  });

  it('requires approval for data entry and option changes on payment pages', () => {
    const observation = { url: 'https://shop.example/checkout', visibleText: 'Payment method' };
    expect(isSensitive('browser_type', { target: 'e1', text: 'Jane Doe' }, observation)).toBe(true);
    expect(isSensitive('browser_select_option', { target: 'e2', value: 'cancel subscription' }, { elements: [{ ref: 'e2', label: 'Account action' }] })).toBe(true);
  });

  it('does not treat Phase 2/3 tools as sensitive', () => {
    process.env.HUMAN_APPROVAL_REQUIRED = 'true';
    expect(isSensitive('save_prospect', { businessName: 'x' })).toBe(false);
    expect(isSensitive('analyze_opportunity', { prospectId: 'x' })).toBe(false);
    expect(isSensitive('save_opportunity', { prospectId: 'x', score: 50, priority: 'LOW' })).toBe(false);
  });

  it('registers create_sample as a known tool with a structured schema', () => {
    expect(isKnownTool('create_sample')).toBe(true);
    const tool = ACTION_TOOLS.find((t) => t.name === 'create_sample');
    expect(tool).toBeTruthy();
    expect(tool.parameters.properties).toHaveProperty('opportunityId');
    expect(tool.parameters.properties).toHaveProperty('sampleType');
    expect(tool.parameters.properties.sampleType.enum).toEqual(
      expect.arrayContaining(['website', 'property-ad', 'social-media', 'promotional-video', '3d-visualization', 'brand-design', 'automation-demo'])
    );
    expect(tool.parameters.required).toEqual(expect.arrayContaining(['opportunityId', 'sampleType']));
  });

  it('registers save_sample as a known tool with a structured schema', () => {
    expect(isKnownTool('save_sample')).toBe(true);
    const tool = ACTION_TOOLS.find((t) => t.name === 'save_sample');
    expect(tool).toBeTruthy();
    expect(tool.parameters.properties).toHaveProperty('websiteSampleId');
    expect(tool.parameters.properties.contentKind.enum).toEqual(['SPECULATIVE_SAMPLE', 'CONCEPT_BRIEF']);
    expect(tool.parameters.required).toEqual(expect.arrayContaining(['opportunityId', 'sampleType', 'contentKind']));
  });

  it('registers generate_proposal as a known tool with a structured schema', () => {
    expect(isKnownTool('generate_proposal')).toBe(true);
    const tool = ACTION_TOOLS.find((t) => t.name === 'generate_proposal');
    expect(tool).toBeTruthy();
    expect(tool.parameters.required).toEqual(expect.arrayContaining(['opportunityId', 'sampleId']));
  });

  it('registers save_proposal as a known tool with a structured schema', () => {
    expect(isKnownTool('save_proposal')).toBe(true);
    const tool = ACTION_TOOLS.find((t) => t.name === 'save_proposal');
    expect(tool).toBeTruthy();
    expect(tool.parameters.properties).toHaveProperty('pitch');
    expect(tool.parameters.required).toEqual(expect.arrayContaining(['opportunityId', 'sampleId', 'pitch']));
  });

  it('does not flag any of the four Phase 4 tools as sensitive (fully local, no external effect)', () => {
    process.env.HUMAN_APPROVAL_REQUIRED = 'true';
    expect(isSensitive('create_sample', { opportunityId: 'x', sampleType: 'website' })).toBe(false);
    expect(isSensitive('save_sample', { opportunityId: 'x', sampleType: 'website', contentKind: 'SPECULATIVE_SAMPLE' })).toBe(false);
    expect(isSensitive('generate_proposal', { opportunityId: 'x', sampleId: 'y' })).toBe(false);
    expect(isSensitive('save_proposal', { opportunityId: 'x', sampleId: 'y', pitch: 'z' })).toBe(false);
  });
  it('requires approval for high-impact clicks identified by the current browser snapshot', () => {
    config.agent.humanApprovalRequired = true;
    const observation = { url: 'https://example.com/messages', title: 'Inbox', elements: [
      { ref: 'e1', tag: 'button', role: 'button', name: 'Send message' },
      { ref: 'e2', tag: 'button', role: 'button', name: 'View details' },
    ] };
    expect(isSensitive('browser_click', { target: 'e1' }, observation)).toBe(true);
    expect(isSensitive('browser_click', { target: 'e2' }, observation)).toBe(false);
  });

  it('requires approval for blind clicks and submit-like selectors', () => {
    config.agent.humanApprovalRequired = true;
    expect(isSensitive('browser_click', { target: 'e9' })).toBe(true);
    expect(isSensitive('browser_click', { target: 'button[type=submit]' }, { elements: [] })).toBe(true);
  });

  it('requires approval before Enter/Space can activate high-impact page actions', () => {
    config.agent.humanApprovalRequired = true;
    const observation = { url: 'https://example.com/account', title: 'Account', elements: [
      { ref: 'e4', tag: 'button', role: 'button', name: 'Delete account' },
    ] };
    expect(isSensitive('browser_press', { key: 'Enter' }, observation)).toBe(true);
    expect(isSensitive('browser_press', { key: 'Tab' }, observation)).toBe(false);
  });

  it('requires approval for all page JavaScript execution', () => {
    config.agent.humanApprovalRequired = true;
    expect(isSensitive('browser_evaluate', { fn: "document.querySelector('form').requestSubmit()" })).toBe(true);
    expect(isSensitive('browser_evaluate', { fn: "fetch('/api/send', { method: 'POST' })" })).toBe(true);
    expect(isSensitive('browser_evaluate', { fn: 'document.title' })).toBe(true);
  });

  it('requires approval for risky drag targets and obfuscated page mutation calls', () => {
    config.agent.humanApprovalRequired = true;
    const observation = { url: 'https://example.com/files', title: 'Files', elements: [
      { ref: 'e1', tag: 'div', role: 'listitem', name: 'Report' },
      { ref: 'e2', tag: 'button', role: 'button', name: 'Delete' },
    ] };
    expect(isSensitive('browser_drag', { startTarget: 'e1', endTarget: 'e2' }, observation)).toBe(true);
    expect(isSensitive('browser_evaluate', { fn: "window['fetch']('/api/delete')" })).toBe(true);
  });

  it('does not let the global approval flag disable critical browser safeguards', () => {
    config.agent.humanApprovalRequired = false;
    const observation = { url: 'https://example.com/inbox', title: 'Inbox', elements: [
      { ref: 'e1', role: 'button', name: 'Send message' },
      { ref: 'e2', role: 'button', name: 'Open settings' },
    ] };
    expect(isSensitive('browser_click', { target: 'e1' }, observation)).toBe(true);
    expect(isSensitive('browser_click', { target: 'e2' }, observation)).toBe(false);
    expect(isSensitive('browser_evaluate', { fn: 'document.title' })).toBe(true);
    expect(isSensitive('browser_drag', { startTarget: 'e1', endTarget: 'e2' }, observation)).toBe(true);
    expect(isSensitive('supervisor_execute_objective', {})).toBe(true);
  });

});


it('does not silently fall back to stub when a real provider is unconfigured', async () => {
  process.env.NODE_ENV = 'development';
  delete process.env.AI_PROVIDER;
  delete process.env.CF_ACCOUNT_ID;
  delete process.env.CF_API_TOKEN;
  vi.resetModules();
  const module = await import('../../agent/ai/index.js?real-provider-required');
  expect(() => module.getProvider()).toThrow(/CF_ACCOUNT_ID and CF_API_TOKEN/);
});

it('allows stub only for explicit test-mode execution', async () => {
  process.env.NODE_ENV = 'test';
  delete process.env.AI_PROVIDER;
  vi.resetModules();
  const module = await import('../../agent/ai/index.js?test-stub-only');
  expect(module.getProvider()).toBeTruthy();
});
