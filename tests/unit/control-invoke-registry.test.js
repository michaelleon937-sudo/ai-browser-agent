import { describe, it, expect } from 'vitest';
import { invokeControlTool, listInvocableTools } from '../../control/invoke.js';

describe('control invoke registry', () => {
  it('registers every fleet, swarm, safety and miracle tool the policy allows', async () => {
    const { ALLOWED_TOOLS } = await import('../../control/policy.js');
    const expected = ALLOWED_TOOLS.filter((t) => /^(fleet|swarm|safety|miracle|obs|domain|sdk)\./.test(t));
    const registered = new Set(listInvocableTools());
    expect(registered.has('supervisor.research')).toBe(true);
    expect(registered.has('supervisor.research.status')).toBe(true);
    expect(registered.has('miracle.radar.ingest')).toBe(true);
    expect(registered.has('miracle.twin.sync_batch')).toBe(true);
    expect(registered.has('miracle.radar.ingest_batch')).toBe(true);
    expect(expected.filter((t) => !registered.has(t))).toEqual([]);
  });

  it('serves read-only fleet and kill-switch status through the HTTP invocation path', async () => {
    for (const toolName of ['fleet.count', 'safety.killed']) {
      const out = await invokeControlTool({ toolName, args: {} });
      expect(out.status).toBe(200);
      expect(out.body.ok).toBe(true);
    }
  });
});
