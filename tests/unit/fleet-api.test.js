import { describe, it, expect, vi } from 'vitest';
import { AGENT_DEFINITIONS } from '../../agents/registry.js';
import { handleFleetControlRequest, getFleetRegistryStats, runScheduledFleetDryRuns } from '../../cloudflare/fleet-api.js';

function env0() {
  const stores = new Map();
  return {
    REPLAY_GUARD: {
      idFromName: (x) => x,
      get(id) {
        return { async fetch(_url, init) {
          const b = JSON.parse(init.body), s = stores.get(id) || new Map(); stores.set(id, s);
          if (b.op === 'get') return new Response(JSON.stringify({ ok: true, value: s.has(b.key) ? s.get(b.key) : null }));
          if (b.op === 'put') { s.set(b.key, b.value); return new Response(JSON.stringify({ ok: true, value: b.value })); }
          return new Response(JSON.stringify({ ok: false }), { status: 400 });
        }};
      }
    },
    AI: { run: vi.fn(async () => ({ response: 'test' })) },
    AI_MODEL: '@cf/openai/gpt-oss-20b'
  };
}
const call = (e, toolName, args = {}, tenantId = 'tenant-a', capabilities = []) =>
  handleFleetControlRequest({ toolName, args, env: e, claims: { tenantId, sub: 'tester', capabilities }, requestId: 'test' });

describe('registry', () => {
  it('loads all 90 unique agents without a circular import', () => {
    expect(AGENT_DEFINITIONS).toHaveLength(90);
    expect(new Set(AGENT_DEFINITIONS.map((x) => x.id)).size).toBe(90);
    expect(getFleetRegistryStats().continuousAgents).toBeGreaterThan(0);
  });
});
describe('tenant isolation', () => {
  it('isolates Client Twin data', async () => {
    const e = env0(), c = ['fleet:tenant_admin'];
    await call(e, 'miracle.twin.upsert', { client: { clientId: 'same', name: 'A' } }, 'tenant-a', c);
    await call(e, 'miracle.twin.upsert', { client: { clientId: 'same', name: 'B' } }, 'tenant-b', c);
    expect((await call(e, 'miracle.twin.get', { clientId: 'same' }, 'tenant-a')).name).toBe('A');
    expect((await call(e, 'miracle.twin.get', { clientId: 'same' }, 'tenant-b')).name).toBe('B');
  });
  it('isolates Opportunity Radar data', async () => {
    const e = env0(), c = ['fleet:tenant_admin'];
    await call(e, 'miracle.radar.import', { items: [{ id: 'same', title: 'A', fitScore: 90 }] }, 'tenant-a', c);
    await call(e, 'miracle.radar.import', { items: [{ id: 'same', title: 'B', fitScore: 10 }] }, 'tenant-b', c);
    const a = await call(e, 'miracle.radar.run', {}, 'tenant-a', c), b = await call(e, 'miracle.radar.run', {}, 'tenant-b', c);
    expect(a.opportunities[0].title).toBe('A');
    expect(a.opportunities[0].score).toBeGreaterThan(b.opportunities[0].score);
  });
  it('isolates event streams', async () => {
    const e = env0();
    await call(e, 'events.publish', { type: 'a.event' }, 'tenant-a', ['events:write']);
    expect((await call(e, 'events.pull', {}, 'tenant-a')).events).toHaveLength(1);
    expect((await call(e, 'events.pull', {}, 'tenant-b')).events).toHaveLength(0);
  });
});
describe('safety and approvals', () => {
  it('defaults to dry-run without calling AI', async () => {
    const e = env0(), a = AGENT_DEFINITIONS[0], s = await call(e, 'fleet.status');
    expect(s.safety.dryRun).toBe(true);
    const j = await call(e, 'fleet.tick', { agentId: a.id, goal: 'inspect safely' }, 'tenant-a', ['fleet:tenant_admin']);
    expect(j.dryRun).toBe(true);
    expect(e.AI.run).not.toHaveBeenCalled();
  });
  it('requires fleet:execute after dry-run is disabled', async () => {
    const e = env0(), a = AGENT_DEFINITIONS[0];
    await call(e, 'safety.dry_run', { enabled: false }, 'tenant-a', ['fleet:tenant_admin']);
    await expect(call(e, 'fleet.tick', { agentId: a.id, goal: 'test', dryRun: false }, 'tenant-a', ['fleet:tenant_admin'])).rejects.toMatchObject({ status: 403 });
    await call(e, 'fleet.tick', { agentId: a.id, goal: 'test', dryRun: false }, 'tenant-a', ['fleet:tenant_admin', 'fleet:execute']);
    expect(e.AI.run).toHaveBeenCalledTimes(1);
  });
  it('tenant kill switch cannot kill another tenant', async () => {
    const e = env0(), a = AGENT_DEFINITIONS[0], c = ['fleet:tenant_admin'];
    await call(e, 'safety.kill', { reason: 'test' }, 'tenant-a', c);
    await expect(call(e, 'fleet.tick', { agentId: a.id, goal: 'test' }, 'tenant-a', c)).rejects.toMatchObject({ status: 423 });
    expect((await call(e, 'safety.killed', {}, 'tenant-b')).killed).toBe(false);
  });
  it('requires platform capability for global kill', async () => {
    const e = env0();
    await expect(call(e, 'safety.kill', { global: true }, 'tenant-a', ['fleet:tenant_admin'])).rejects.toMatchObject({ status: 403 });
    await expect(call(e, 'safety.kill', { global: true }, 'tenant-a', ['fleet:platform_admin'])).resolves.toMatchObject({ global: true, killed: true });
  });
  it('keeps communications unsent after approval', async () => {
    const e = env0(), d = await call(e, 'comms.draft', { channel: 'email', recipient: 'client@example.test', subject: 'Offer', body: 'Draft only' }, 'tenant-a', ['comms:draft']);
    expect(d.approvalStatus).toBe('pending'); expect(d.sendEnabled).toBe(false);
    const a = await call(e, 'comms.approve', { draftId: d.id, approved: true }, 'tenant-a', ['comms:approve']);
    expect(a.approvalStatus).toBe('approved'); expect(a.sendEnabled).toBe(false);
  });
  it('creates the 500-customer profit loop as a no-outbound dry-run', async () => {
    const e = env0(), r = await call(e, 'profit.dry_run', { targetCount: 500 }, 'tenant-a', ['fleet:tenant_admin']);
    expect(r.targetCount).toBe(500); expect(r.dryRun).toBe(true);
    expect(r.outboundEnabled).toBe(false); expect(r.paymentActionsEnabled).toBe(false);
  });
  it('runs daily profit schedule in dry-run mode', async () => {
    const e = env0(); await call(e, 'fleet.status');
    const r = await runScheduledFleetDryRuns(e, new Date('2026-12-22T06:00:00.000Z').getTime());
    expect(r.tenantsVisited).toBe(1); expect(r.profitRuns).toBe(1);
    expect((await call(e, 'profit.status'))[0].targetCount).toBe(500);
  });
});
