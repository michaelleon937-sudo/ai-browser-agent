import { describe, expect, it, vi } from 'vitest';
import { createAgentFederation, createFederatedSpecialistFactory } from '../../orchestration/federation.js';
import { createAgentRegistry } from '../../orchestration/agent-registry.js';

const card = {
  name: 'Research Specialist',
  description: 'Remote research agent',
  version: '1.0.0',
  supportedInterfaces: [{ url: 'https://research.example/a2a', protocolBinding: 'JSONRPC', protocolVersion: '1.0' }],
  skills: [{ id: 'company-research', tags: ['research', 'web'] }],
};
function response(payload, status = 200) {
  return { ok: status >= 200 && status < 300, status, url: '', headers: { get: () => String(Buffer.byteLength(JSON.stringify(payload))) }, text: async () => JSON.stringify(payload) };
}
function make(fetchImpl, peers) {
  return createAgentFederation({
    peers: peers || [{ id: 'research-peer', url: 'https://research.example', agentCardUrl: 'https://research.example/.well-known/agent-card.json', capabilities: ['research', 'company-research'], authToken: 'peer-token' }],
    fetchImpl,
    tenantTokenProvider: async ({ tenantId }) => 'signed:' + tenantId,
  });
}

describe('trusted A2A federation', () => {
  it('discovers only capabilities explicitly allowed by platform configuration', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response(card));
    const federation = make(fetchImpl);
    const agent = await federation.discoverPeer('research-peer');
    expect(agent.capabilities).toEqual(['research', 'company-research']);
    expect(federation.listPeers()[0].discovered).toBe(true);
    expect(fetchImpl).toHaveBeenCalledWith('https://research.example/.well-known/agent-card.json', expect.objectContaining({ redirect: 'error' }));
  });

  it('rejects insecure, duplicate, or credentialed peer configuration', () => {
    expect(() => make(vi.fn(), [{ id: 'peer-one', url: 'http://peer.example', capabilities: ['research'], authToken: 'x' }])).toThrow(/HTTPS/);
    expect(() => make(vi.fn(), [{ id: 'peer-one', url: 'https://u:p@peer.example', capabilities: ['research'], authToken: 'x' }])).toThrow(/HTTPS/);
    expect(() => make(vi.fn(), [
      { id: 'peer-one', url: 'https://one.example', capabilities: ['research'], authToken: 'x' },
      { id: 'peer-one', url: 'https://two.example', capabilities: ['research'], authToken: 'x' },
    ])).toThrow(/Duplicate/);
  });

  it('rejects cross-origin endpoints and unconfigured capabilities', async () => {
    const malicious = { ...card, supportedInterfaces: [{ url: 'https://evil.example/a2a', protocolBinding: 'JSONRPC', protocolVersion: '1.0' }] };
    await expect(make(vi.fn().mockResolvedValue(response(malicious))).discoverPeer('research-peer')).rejects.toThrow(/escaped/);
    const unrelated = { ...card, skills: [{ id: 'payments', tags: ['billing'] }] };
    await expect(make(vi.fn().mockResolvedValue(response(unrelated))).discoverPeer('research-peer')).rejects.toThrow(/configured capabilities/);
  });

  it('dispatches tenant-scoped tasks with stable idempotency and matching JSON-RPC ids', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(response(card))
      .mockImplementationOnce(async (_url, init) => {
        const request = JSON.parse(init.body);
        expect(request.method).toBe('SendMessage');
        expect(request.params.message.parts[0].text).toBe('Research Acme Ltd');
        expect(init.headers.authorization).toBe('Bearer peer-token');
        expect(init.headers['X-Nexora-Tenant-Token']).toBe('signed:tenant-a');
        expect(init.headers['Idempotency-Key']).toBe('tenant-a:research:001');
        return response({ jsonrpc: '2.0', id: request.id, result: { task: { id: 'remote-1', status: { state: 'TASK_STATE_SUBMITTED' } } } });
      });
    const result = await make(fetchImpl).sendTask('research-peer', { tenantId: 'tenant-a', goal: 'Research Acme Ltd', idempotencyKey: 'tenant-a:research:001' });
    expect(result.task.id).toBe('remote-1');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('rejects mismatched RPC ids and oversized responses', async () => {
    const mismatch = vi.fn().mockResolvedValueOnce(response(card)).mockResolvedValueOnce(response({ jsonrpc: '2.0', id: 'wrong', result: {} }));
    await expect(make(mismatch).sendTask('research-peer', { tenantId: 'tenant-a', goal: 'Research Acme', idempotencyKey: 'research-001' })).rejects.toThrow(/does not match/);
    const oversized = { ...card, description: 'x'.repeat(70_000) };
    await expect(make(vi.fn().mockResolvedValue(response(oversized))).discoverPeer('research-peer')).rejects.toThrow(/size limit/);
  });

  it('polls a remote task through completion and returns remote artifacts', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(response(card))
      .mockImplementationOnce(async (_url, init) => {
        const request = JSON.parse(init.body);
        return response({ jsonrpc: '2.0', id: request.id, result: { task: { id: 'remote-2', status: { state: 'TASK_STATE_SUBMITTED' } } } });
      })
      .mockImplementationOnce(async (_url, init) => {
        const request = JSON.parse(init.body);
        return response({ jsonrpc: '2.0', id: request.id, result: { id: 'remote-2', status: { state: 'TASK_STATE_COMPLETED' }, artifacts: [{ name: 'Research brief', parts: [{ text: 'Verified brief' }] }] } });
      });
    const result = await make(fetchImpl).runTask('research-peer', { tenantId: 'tenant-a', goal: 'Research Acme', idempotencyKey: 'research-002' }, { pollIntervalMs: 0, maxWaitMs: 5_000 });
    expect(result.ok).toBe(true);
    expect(result.artifacts[0].name).toBe('Research brief');
  });

  it('refuses dispatch without tenant context or stable idempotency', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response(card));
    const federation = make(fetchImpl);
    await expect(federation.sendTask('research-peer', { goal: 'Research Acme', idempotencyKey: 'research-003' })).rejects.toThrow(/tenantId/);
    await expect(federation.sendTask('research-peer', { tenantId: 'tenant-a', goal: 'Research Acme', idempotencyKey: 'x' })).rejects.toThrow(/idempotency/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('composes discovered peers as approval-gated specialists in the local registry', async () => {
    const registry = createAgentRegistry([{
      id: 'local_research',
      capabilities: ['research'],
      allowedTools: ['local.read'],
      handlers: { 'local.read': async () => ({ ok: true }) },
    }]);
    const federation = {
      discoverAll: async () => [{ id: 'research-peer', name: 'Research Peer', capabilities: ['research'] }],
      runTask: vi.fn().mockResolvedValue({
        ok: true,
        state: 'TASK_STATE_COMPLETED',
        task: { id: 'remote-approval-1' },
        artifacts: [{ name: 'Research', parts: [{ text: 'Verified research' }] }],
      }),
    };
    const bridge = await createFederatedSpecialistFactory({ registry, federation, tenantId: 'tenant-a' });
    expect(bridge.specialists).toHaveLength(1);
    const specialist = bridge.specialists[0];
    const tool = specialist.allowedTools[0];
    await expect(bridge.registry.execute(specialist.id, tool, {
      goal: 'Research Acme', idempotencyKey: 'tenant-a:research:10',
    }, { tenantId: 'tenant-a', planId: 'plan-a', stepId: 'step-a' })).rejects.toMatchObject({ code: 'AGENT_APPROVAL_REQUIRED' });
    const result = await bridge.registry.execute(specialist.id, tool, {
      goal: 'Research Acme', idempotencyKey: 'tenant-a:research:10',
    }, { tenantId: 'tenant-a', planId: 'plan-a', stepId: 'step-a', approved: true });
    expect(result).toMatchObject({ ok: true, remoteAgentId: 'research-peer', remoteTaskId: 'remote-approval-1', verificationRequired: true });
    await bridge.registry.execute(specialist.id, tool, { goal: 'Research Acme', idempotencyKey: 'model-key-must-not-win' }, { tenantId: 'tenant-a', planId: 'plan-a', stepId: 'step-a', approved: true });
    const keys = federation.runTask.mock.calls.map((call) => call[1].idempotencyKey);
    expect(keys[0]).toMatch(/^a2a_[a-f0-9]{48}$/);
    expect(keys[1]).toBe(keys[0]);
    expect(federation.runTask).toHaveBeenCalledWith('research-peer', expect.objectContaining({ tenantId: 'tenant-a', goal: 'Research Acme' }), expect.any(Object));
    expect(bridge.dispose().disposed).toBe(1);
    expect(bridge.registry.get(specialist.id)).toBeNull();
    expect(registry.get(specialist.id)).toBeNull();
  });

  it('prevents a delegated specialist from crossing its bound tenant', async () => {
    const registry = createAgentRegistry([]);
    const federation = {
      discoverAll: async () => [{ id: 'research-peer', name: 'Research Peer', capabilities: ['research'] }],
      runTask: vi.fn(),
    };
    const bridge = await createFederatedSpecialistFactory({ registry, federation, tenantId: 'tenant-a', requireApproval: false });
    const specialist = bridge.specialists[0];
    await expect(bridge.registry.execute(specialist.id, specialist.allowedTools[0], {
      goal: 'Research Acme', idempotencyKey: 'tenant-a:research:11',
    }, { tenantId: 'tenant-b' })).rejects.toMatchObject({ code: 'A2A_TENANT_MISMATCH' });
    expect(federation.runTask).not.toHaveBeenCalled();
    bridge.dispose();
  });

});


it('isolates concurrent tenant registries and their remote handler closures', async () => {
  const baseRegistry = createAgentRegistry([{
    id: 'base_research', capabilities: ['research'], allowedTools: ['local.search'],
    handlers: { 'local.search': async () => ({ ok: true }) },
  }]);
  const makeFederation = (tenant) => ({
    discoverAll: async () => [{ id: 'research-peer', name: 'Research Peer', capabilities: ['research'] }],
    runTask: vi.fn().mockResolvedValue({ ok: true, state: 'TASK_STATE_COMPLETED', task: { id: 'remote-' + tenant }, artifacts: [] }),
  });
  const federationA = makeFederation('tenant-a');
  const federationB = makeFederation('tenant-b');
  const [bridgeA, bridgeB] = await Promise.all([
    createFederatedSpecialistFactory({ registry: baseRegistry, federation: federationA, tenantId: 'tenant-a', requireApproval: false }),
    createFederatedSpecialistFactory({ registry: baseRegistry, federation: federationB, tenantId: 'tenant-b', requireApproval: false }),
  ]);
  const specialistA = bridgeA.specialists[0];
  const specialistB = bridgeB.specialists[0];
  expect(baseRegistry.get(specialistA.id)).toBeNull();
  expect(baseRegistry.get(specialistB.id)).toBeNull();
  expect(bridgeA.registry.get(specialistA.id)).not.toBeNull();
  expect(bridgeA.registry.get(specialistB.id)).toBeNull();
  expect(bridgeB.registry.get(specialistB.id)).not.toBeNull();
  expect(bridgeB.registry.get(specialistA.id)).toBeNull();
  await bridgeA.registry.execute(specialistA.id, specialistA.allowedTools[0], { goal: 'A task', idempotencyKey: 'tenant-a:task:001' }, { tenantId: 'tenant-a', planId: 'plan-a', stepId: 'step-a' });
  await bridgeB.registry.execute(specialistB.id, specialistB.allowedTools[0], { goal: 'B task', idempotencyKey: 'tenant-b:task:001' }, { tenantId: 'tenant-b', planId: 'plan-b', stepId: 'step-b' });
  expect(federationA.runTask).toHaveBeenCalledWith('research-peer', expect.objectContaining({ tenantId: 'tenant-a', goal: 'A task' }), expect.any(Object));
  expect(federationB.runTask).toHaveBeenCalledWith('research-peer', expect.objectContaining({ tenantId: 'tenant-b', goal: 'B task' }), expect.any(Object));
  bridgeA.dispose();
  bridgeB.dispose();
});


it('requires explicit trusted tenant context for remote specialist execution', async () => {
  const registry = createAgentRegistry([]);
  const federation = { discoverAll: async () => [{ id: 'research-peer', name: 'Research Peer', capabilities: ['research'] }], runTask: vi.fn() };
  const bridge = await createFederatedSpecialistFactory({ registry, federation, tenantId: 'tenant-a', requireApproval: false });
  const specialist = bridge.specialists[0];
  await expect(bridge.registry.execute(specialist.id, specialist.allowedTools[0], { goal: 'Research Acme' }, { planId: 'plan-a', stepId: 'step-a' }))
    .rejects.toMatchObject({ code: 'A2A_TENANT_MISMATCH' });
  expect(federation.runTask).not.toHaveBeenCalled();
  bridge.dispose();
});


it('refreshes cached Agent Cards after the configured TTL', async () => {
  let clock = 0;
  let version = 1;
  const fetchImpl = vi.fn(async () => response({ ...card, name: `Research Specialist v${version}`, version: String(version) }));
  const federation = createAgentFederation({ ...{ peers: [{ id: 'research-peer', url: 'https://research.example', capabilities: ['research'], authToken: 'peer-token' }], fetchImpl, tenantTokenProvider: async () => 'signed:tenant-a', now: () => clock }, agentCardCacheTtlMs: 5000 });
  expect((await federation.discoverPeer('research-peer')).name).toBe('Research Specialist v1');
  version = 2;
  expect((await federation.discoverPeer('research-peer')).name).toBe('Research Specialist v1');
  clock = 5001;
  expect((await federation.discoverPeer('research-peer')).name).toBe('Research Specialist v2');
  expect(fetchImpl).toHaveBeenCalledTimes(2);
});

it('cancels a remote task when the local wait deadline expires', async () => {
  let clock = 0;
  const fetchImpl = vi.fn(async (_url, init = {}) => {
    if (!init.body) return response(card);
    const request = JSON.parse(init.body);
    if (request.method === 'SendMessage') return response({ jsonrpc: '2.0', id: request.id, result: { task: { id: 'remote-timeout', status: { state: 'TASK_STATE_SUBMITTED' } } } });
    if (request.method === 'CancelTask') return response({ jsonrpc: '2.0', id: request.id, result: { task: { id: 'remote-timeout', status: { state: 'TASK_STATE_CANCELED' } } } });
    if (request.method === 'GetTask') return response({ jsonrpc: '2.0', id: request.id, result: { task: { id: 'remote-timeout', status: { state: 'TASK_STATE_WORKING' } } } });
    throw new Error(`Unexpected A2A method ${request.method}`);
  });
  const federation = createAgentFederation({ peers: [{ id: 'research-peer', url: 'https://research.example', capabilities: ['research'], authToken: 'peer-token' }], fetchImpl, tenantTokenProvider: async () => 'signed:tenant-a', now: () => { const value = clock; clock += 2000; return value; } });
  await expect(federation.runTask('research-peer', { tenantId: 'tenant-a', goal: 'Research Acme', idempotencyKey: 'research-timeout' }, { maxWaitMs: 1000, pollIntervalMs: 0 }))
    .rejects.toMatchObject({ code: 'A2A_REMOTE_TASK_TIMEOUT' });
  const cancelCall = fetchImpl.mock.calls.find(([, init]) => init.body && JSON.parse(init.body).method === 'CancelTask');
  expect(cancelCall).toBeDefined();
  expect(cancelCall[1].headers['Idempotency-Key']).toMatch(/^a2a_cancel_[a-f0-9]{48}$/);
});

it('surfaces remote input-required tasks instead of polling indefinitely', async () => {
  const fetchImpl = vi.fn(async (_url, init = {}) => {
    if (!init.body) return response(card);
    const request = JSON.parse(init.body);
    return response({ jsonrpc: '2.0', id: request.id, result: { task: { id: 'remote-input', status: { state: 'TASK_STATE_INPUT_REQUIRED' } } } });
  });
  const federation = make(fetchImpl);
  const result = await federation.runTask('research-peer', { tenantId: 'tenant-a', goal: 'Research Acme', idempotencyKey: 'research-input' }, { pollIntervalMs: 0 });
  expect(result).toMatchObject({ ok: false, requiresHumanInput: true, state: 'TASK_STATE_INPUT_REQUIRED' });
  expect(fetchImpl).toHaveBeenCalledTimes(2);
});
