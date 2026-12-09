import { describe, it, expect } from 'vitest';
import { createAgentRegistry } from '../../orchestration/agent-registry.js';

describe('specialist agent registry', () => {
  it('registers and discovers specialists by capability and tool', () => {
    const registry = createAgentRegistry([{
      id: 'web_research', capabilities: ['research'], allowedTools: ['search.web'],
      handlers: { 'search.web': async ({ query }) => ({ query }) },
    }]);
    expect(registry.resolve({ capability: 'research', tool: 'search.web' })).toBe('web_research');
    expect(registry.find({ capability: 'research' })).toHaveLength(1);
  });

  it('denies tools outside the specialist allowlist', async () => {
    const registry = createAgentRegistry([{
      id: 'limited_agent', capabilities: ['research'], allowedTools: ['search.web'],
      handlers: { 'search.web': async () => ({ ok: true }) },
    }]);
    await expect(registry.execute('limited_agent', 'payments.charge', {})).rejects.toMatchObject({ code: 'AGENT_TOOL_DENIED' });
  });

  it('enforces specialist concurrency and releases slots after completion', async () => {
    let release;
    const registry = createAgentRegistry([{
      id: 'single_worker', capabilities: ['research'], allowedTools: ['search.web'], maxConcurrent: 1,
      handlers: { 'search.web': () => new Promise((resolve) => { release = resolve; }) },
    }]);
    const running = registry.execute('single_worker', 'search.web', {});
    await Promise.resolve();
    await expect(registry.execute('single_worker', 'search.web', {})).rejects.toMatchObject({ code: 'AGENT_BUSY', retryable: true });
    release({ ok: true });
    await running;
    expect(registry.authorize('single_worker', 'search.web').allowed).toBe(true);
  });

  it('does not execute approval-gated tools before explicit approval', async () => {
    let calls = 0;
    const registry = createAgentRegistry([{
      id: 'gated_agent', capabilities: ['delivery'], allowedTools: ['delivery.publish'],
      requiresApprovalFor: ['delivery.publish'],
      handlers: { 'delivery.publish': async () => { calls++; return { published: true }; } },
    }]);
    await expect(registry.execute('gated_agent', 'delivery.publish', {})).rejects.toMatchObject({ code: 'AGENT_APPROVAL_REQUIRED', requiresHumanApproval: true });
    expect(calls).toBe(0);
    await expect(registry.execute('gated_agent', 'delivery.publish', {}, { approved: true })).resolves.toEqual({ published: true });
    expect(calls).toBe(1);
  });

  it('requires handlers for every explicitly allowed tool', () => {
    expect(() => createAgentRegistry([{
      id: 'bad_agent', capabilities: ['research'], allowedTools: ['search.web'], handlers: {},
    }])).toThrow(/no handler/);
  });
});


it('requires explicit approval for tools marked sensitive', async () => {
  const registry = createAgentRegistry([{
    id: 'approval_agent', capabilities: ['delivery'], allowedTools: ['delivery.send'],
    requiresApprovalFor: ['delivery.send'],
    handlers: { 'delivery.send': async () => ({ sent: true }) },
  }]);
  await expect(registry.execute('approval_agent', 'delivery.send', {})).rejects.toMatchObject({ code: 'AGENT_APPROVAL_REQUIRED' });
  await expect(registry.execute('approval_agent', 'delivery.send', {}, { approved: true })).resolves.toEqual({ sent: true });
});


it('exposes a trusted in-process catalog without exposing denied handlers', () => {
  const allowedHandler = async () => ({ ok: true });
  const deniedHandler = async () => ({ secret: true });
  const registry = createAgentRegistry([
    {
      id: 'catalog_allowed',
      capabilities: ['research'],
      allowedTools: ['search.web'],
      handlers: { 'search.web': allowedHandler },
    },
    {
      id: 'catalog_denied',
      capabilities: ['payments'],
      allowedTools: ['payments.charge'],
      deniedTools: ['payments.charge'],
      handlers: { 'payments.charge': deniedHandler },
    },
  ]);
  const catalog = registry.getToolCatalog();
  expect(catalog.map((entry) => entry.tool)).toEqual(['payments.charge', 'search.web']);
  expect(catalog.find((entry) => entry.tool === 'search.web').handler).toBe(allowedHandler);
  expect(catalog.find((entry) => entry.tool === 'search.web').ambiguous).toBe(false);
  expect(catalog.find((entry) => entry.tool === 'payments.charge').denied).toBe(true);
});


it('forks a clean registry with trusted static handlers and excludes ephemeral specialists', async () => {
  const registry = createAgentRegistry([
    { id: 'static_agent', capabilities: ['research'], allowedTools: ['search.web'], handlers: { 'search.web': async () => ({ source: 'static' }) } },
    { id: 'ephemeral_agent', capabilities: ['research'], allowedTools: ['search.temp'], ephemeral: true, handlers: { 'search.temp': async () => ({ source: 'ephemeral' }) } },
  ]);
  const child = registry.fork();
  expect(child.get('static_agent')).not.toBeNull();
  expect(child.get('ephemeral_agent')).toBeNull();
  await expect(child.execute('static_agent', 'search.web', {})).resolves.toEqual({ source: 'static' });
  expect(registry.get('ephemeral_agent').ephemeral).toBe(true);
});
