import { describe, expect, it, vi } from 'vitest';
import {
  normalizeToolCalls,
  normalizeAllowedDomains,
  isAllowedHost,
  isSensitiveAction,
  buildSystemPrompt,
  createAgentCard,
  handleAgentRequest,
} from '../../cloudflare/agent-runtime.js';

class ControlError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

function helpers() {
  return {
    ControlError,
    authenticateControlRequest: async () => ({ tenantId: 'tenant-a', sub: 'operator-a', jti: 'test-jti', exp: Math.floor(Date.now() / 1000) + 300 }),
    json: (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } }),
    assertPublicHttpUrl: (value) => {
      const url = new URL(value);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hostname === 'localhost' || url.hostname.endsWith('.local')) throw new ControlError(400, 'unsafe_url', 'Unsafe URL');
      return url;
    },
    bytesToBase64: (bytes) => Buffer.from(bytes).toString('base64'),
  };
}

function fakeBrowser() {
  const page = {
    name: '', currentUrl: 'about:blank', clickCount: 0,
    async evaluate(fn, arg) {
      const source = String(fn);
      if (source.includes('window.name = name') || source.includes('window.name = marker')) { this.name = arg; return; }
      if (source.includes('window.name')) return this.name;
      if (source.includes('document.activeElement')) return false;
      if (source.includes('document.title')) return { title: 'Example Domain', description: 'Test page', text: 'Verified example content', links: [], controls: [] };
      return null;
    },
    async setViewport() {}, setDefaultNavigationTimeout() {}, setDefaultTimeout() {},
    async goto(url) { this.currentUrl = url; return { status: () => 200 }; },
    url() { return this.currentUrl; }, async title() { return 'Example Domain'; },
    async waitForTimeout() {}, async waitForSelector() {},
    async $eval(selector) { return selector === '#menu' ? { tag: 'button', type: 'button', text: 'Open menu', ariaLabel: 'Open menu', title: '', name: 'menu', href: '' } : { tag: 'button', type: 'submit', text: 'Send', ariaLabel: 'Send', title: '', name: 'send', href: '' }; },
    async click() { this.clickCount += 1; },
    async type() {}, async select() {}, async screenshot() { return new Uint8Array([1, 2, 3]); },
    keyboard: { async press() {} }, async close() {},
  };
  const browser = {
    async pages() { return [page]; }, async newPage() { return page; },
    sessionId() { return 'browser-session-test'; }, async disconnect() {}, async close() {},
  };
  return { page, browser, puppeteer: { launch: async () => browser, connect: async () => browser } };
}

function fakeEnv(aiRun) {
  const stores = new Map();
  const REPLAY_GUARD = {
    idFromName: (id) => id,
    get(id) {
      if (!stores.has(id)) stores.set(id, new Map());
      const store = stores.get(id);
      return { async fetch(_url, init) {
        const body = JSON.parse(init.body);
        if (body.op === 'get') return Response.json({ value: store.get(body.key) ?? null });
        if (body.op === 'put') { store.set(body.key, body.value); return Response.json({ stored: true }); }
        if (body.op === 'delete' || body.op === 'unlock') { store.delete(body.key); return Response.json({ deleted: true }); }
        if (body.op === 'lock') {
          const current = store.get(body.key);
          if (current && current.expiresAt > Date.now()) return Response.json({ locked: false });
          store.set(body.key, { expiresAt: Date.now() + body.ttlSeconds * 1000 });
          return Response.json({ locked: true });
        }
        return new Response('unsupported', { status: 400 });
      } };
    },
  };
  return { env: { AI: { run: aiRun }, AI_MODEL: '@cf/openai/gpt-oss-20b', BROWSER: {}, REPLAY_GUARD }, stores };
}

function request(path, body) {
  return new Request(`https://agent-preview.example${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
}

describe('Cloudflare agent runtime', () => {
  it('normalizes gpt-oss tool calls and rejects unsafe domain matching', () => {
    const calls = normalizeToolCalls({ choices: [{ message: { tool_calls: [{ id: 'c1', function: { name: 'browser_navigate', arguments: '{"url":"https://example.com"}' } }] } }] });
    expect(calls[0]).toMatchObject({ id: 'c1', name: 'browser_navigate', args: { url: 'https://example.com' } });
    expect(normalizeToolCalls({ choices: [{ message: { content: '{"name":"browser_snapshot","arguments":{}}' } }] })[0].name).toBe('browser_snapshot');
    expect(normalizeAllowedDomains(['https://example.com/', 'www.example.com'])).toEqual(['example.com', 'www.example.com']);
    expect(isAllowedHost('app.example.com', ['example.com'])).toBe(true);
    expect(isAllowedHost('evil-example.com', ['example.com'])).toBe(false);
    expect(isSensitiveAction({ tag: 'button', type: 'submit', text: 'Continue' })).toBe(true);
    expect(isSensitiveAction({ tag: 'button', type: 'button', text: 'Open menu' })).toBe(false);
    expect(buildSystemPrompt('research', ['example.com'])).toContain('untrusted data');
    expect(createAgentCard('https://preview.example').url).toBe('https://preview.example/a2a');
  });

  it('runs a browser task through tool calls and requires verifiable evidence to complete', async () => {
    const browser = fakeBrowser();
    const aiRun = vi.fn(async (_model, { messages }) => {
      if (!messages.some((message) => message.role === 'tool')) return { choices: [{ message: { tool_calls: [{ id: 'nav-1', type: 'function', function: { name: 'browser_navigate', arguments: JSON.stringify({ url: 'https://example.com' }) } }] } }] };
      const tool = messages.filter((message) => message.role === 'tool').at(-1);
      const evidenceId = JSON.parse(tool.content).eventId;
      return { choices: [{ message: { tool_calls: [{ id: 'done-1', type: 'function', function: { name: 'task_complete', arguments: JSON.stringify({ summary: 'Page inspected and verified', evidenceIds: [evidenceId] }) } }] } }] };
    });
    const { env } = fakeEnv(aiRun);
    const response = await handleAgentRequest(request('/api/agent/v1/run', { goal: 'Inspect example.com and verify its title', taskId: 'inspect-1', allowedDomains: ['example.com'] }), env, {}, browser.puppeteer, helpers());
    const result = await response.json();
    expect(result).toMatchObject({ ok: true, status: 'completed', taskId: 'inspect-1', summary: 'Page inspected and verified' });
    expect(result.evidenceIds).toHaveLength(1);
    expect(aiRun).toHaveBeenCalledTimes(2);
  });

  it('pauses on an innocuous-looking page control because click handlers are untrusted', async () => {
    const browser = fakeBrowser();
    const aiRun = vi.fn(async (_model, { messages }) => {
      if (!messages.some((message) => message.role === 'tool')) return { choices: [{ message: { tool_calls: [{ id: 'nav-menu', type: 'function', function: { name: 'browser_navigate', arguments: JSON.stringify({ url: 'https://example.com' }) } }] } }] };
      return { choices: [{ message: { tool_calls: [{ id: 'click-menu', type: 'function', function: { name: 'browser_click', arguments: JSON.stringify({ target: '#menu' }) } }] } }] };
    });
    const { env } = fakeEnv(aiRun);
    const response = await handleAgentRequest(request('/api/agent/v1/run', { goal: 'Inspect the page without taking unapproved actions', taskId: 'menu-approval-1', allowedDomains: ['example.com'] }), env, {}, browser.puppeteer, helpers());
    const result = await response.json();
    expect(result.status).toBe('awaiting_approval');
    expect(browser.page.clickCount).toBe(0);
  });

  it('signals cancellation to an active task loop without stealing its lock', async () => {
    const browser = fakeBrowser();
    const aiRun = vi.fn(async (_model, { messages }) => {
      if (!messages.some((message) => message.role === 'tool')) return { choices: [{ message: { tool_calls: [{ id: 'nav-cancel', type: 'function', function: { name: 'browser_navigate', arguments: JSON.stringify({ url: 'https://example.com' }) } }] } }] };
      return { choices: [{ message: { tool_calls: [{ id: 'click-cancel', type: 'function', function: { name: 'browser_click', arguments: JSON.stringify({ target: '#send' }) } }] } }] };
    });
    const { env, stores } = fakeEnv(aiRun);
    const h = helpers();
    const start = await handleAgentRequest(request('/api/agent/v1/run', { goal: 'Stop safely before an unapproved click', taskId: 'cancel-active-1', allowedDomains: ['example.com'] }), env, {}, browser.puppeteer, h);
    const pending = await start.json();
    expect(pending.status).toBe('awaiting_approval');
    const taskStore = stores.get('agent-state:tenant-a:cancel-active-1');
    taskStore.set('agent_lock', { expiresAt: Date.now() + 120000 });

    const cancelled = await handleAgentRequest(request('/api/agent/v1/cancel', { taskId: 'cancel-active-1' }), env, {}, browser.puppeteer, h);
    expect((await cancelled.json()).status).toBe('cancellation_requested');
    expect(taskStore.get('agent_cancel_requested')).toBe(true);
    expect(browser.page.clickCount).toBe(0);

    taskStore.delete('agent_lock');
    const continued = await handleAgentRequest(request('/api/agent/v1/continue', { taskId: 'cancel-active-1' }), env, {}, browser.puppeteer, h);
    expect((await continued.json()).status).toBe('cancelled');
    expect(taskStore.get('agent_state').status).toBe('cancelled');
    expect(taskStore.has('agent_cancel_requested')).toBe(false);
    expect(browser.page.clickCount).toBe(0);
    expect(aiRun).toHaveBeenCalledTimes(2);
  });

  it('pauses on a submit action and executes it only after explicit approval', async () => {
    const browser = fakeBrowser();
    const aiRun = vi.fn(async (_model, { messages }) => {
      if (!messages.some((message) => message.role === 'tool')) return { choices: [{ message: { tool_calls: [{ id: 'nav-2', type: 'function', function: { name: 'browser_navigate', arguments: JSON.stringify({ url: 'https://example.com' }) } }] } }] };
      if (!messages.some((message) => message.content?.includes('approvalRequired'))) return { choices: [{ message: { tool_calls: [{ id: 'click-1', type: 'function', function: { name: 'browser_click', arguments: JSON.stringify({ target: '#send' }) } }] } }] };
      const evidence = messages.filter((message) => message.role === 'system').map((message) => message.content).join('\n').match(/Evidence event: ([0-9a-f-]{36})/i)?.[1];
      return { choices: [{ message: { tool_calls: [{ id: 'done-2', type: 'function', function: { name: 'task_complete', arguments: JSON.stringify({ summary: 'Approved action executed and verified', evidenceIds: [evidence] }) } }] } }] };
    });
    const { env, stores } = fakeEnv(aiRun);
    const h = helpers();
    const start = await handleAgentRequest(request('/api/agent/v1/run', { goal: 'Inspect the page and submit only after approval', taskId: 'approval-1', allowedDomains: ['example.com'] }), env, {}, browser.puppeteer, h);
    const pending = await start.json();
    expect(pending.status).toBe('awaiting_approval');
    expect(browser.page.clickCount).toBe(0);
    const taskStore = stores.get('agent-state:tenant-a:approval-1');
    taskStore.set('agent_lock', { expiresAt: Date.now() + 120000 });
    await expect(handleAgentRequest(request('/api/agent/v1/approve', { taskId: 'approval-1', approvalId: pending.approvalId, approved: true }), env, {}, browser.puppeteer, h)).rejects.toMatchObject({ status: 409, code: 'task_already_running' });
    expect(taskStore.get('agent_state').status).toBe('awaiting_approval');
    taskStore.delete('agent_lock');
    const approved = await handleAgentRequest(request('/api/agent/v1/approve', { taskId: 'approval-1', approvalId: pending.approvalId, approved: true }), env, {}, browser.puppeteer, h);
    expect((await approved.json()).status).toBe('approved');
    const continued = await handleAgentRequest(request('/api/agent/v1/continue', { taskId: 'approval-1', maxSteps: 4 }), env, {}, browser.puppeteer, h);
    expect((await continued.json()).status).toBe('completed');
    expect(browser.page.clickCount).toBe(1);
  });
});
