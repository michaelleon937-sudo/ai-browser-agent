import { describe, it, expect } from 'vitest';
import { createAgentRegistry } from '../../orchestration/agent-registry.js';
import { createSpecialistFactory } from '../../orchestration/specialist-factory.js';

describe('trusted dynamic specialist factory', () => {
  it('composes an ephemeral specialist from a trusted handler and retires it', async () => {
    const registry = createAgentRegistry([{
      id: 'research_base',
      capabilities: ['research'],
      allowedTools: ['search.web'],
      handlers: { 'search.web': async ({ query }) => ({ query, evidence: ['source-a'] }) },
    }]);
    const factory = createSpecialistFactory({ registry });
    const specialist = factory.spawn({
      capability: 'market_analysis',
      tools: ['search.web'],
      description: 'Temporary market-analysis specialist',
    });
    expect(specialist.dynamic).toBe(true);
    expect(registry.get(specialist.id).ephemeral).toBe(true);
    expect(specialist.capabilities).toEqual(['market_analysis']);
    expect(registry.resolve({ capability: 'market_analysis', tool: 'search.web' })).toBe(specialist.id);
    await expect(registry.execute(specialist.id, 'search.web', { query: 'market size' }))
      .resolves.toEqual({ query: 'market size', evidence: ['source-a'] });
    expect(factory.retire(specialist.id)).toBe(true);
    expect(registry.get(specialist.id)).toBeNull();
    expect(registry.get('research_base')).not.toBeNull();
  });

  it('inherits approval requirements and cannot weaken them', async () => {
    const registry = createAgentRegistry([{
      id: 'publisher_base',
      capabilities: ['publishing'],
      allowedTools: ['delivery.publish'],
      requiresApprovalFor: ['delivery.publish'],
      handlers: { 'delivery.publish': async () => ({ published: true }) },
    }]);
    const factory = createSpecialistFactory({ registry });
    const specialist = factory.spawn({ capability: 'campaign_delivery', tools: ['delivery.publish'] });
    expect(specialist.requiresApprovalFor).toContain('delivery.publish');
    await expect(registry.execute(specialist.id, 'delivery.publish', {}))
      .rejects.toMatchObject({ code: 'AGENT_APPROVAL_REQUIRED', requiresHumanApproval: true });
    await expect(registry.execute(specialist.id, 'delivery.publish', {}, { approved: true }))
      .resolves.toEqual({ published: true });
    factory.dispose();
  });

  it('rejects unknown, protected, ambiguous and over-broad tool assignments', () => {
    const first = async () => ({ value: 1 });
    const second = async () => ({ value: 2 });
    const registry = createAgentRegistry([
      { id: 'source_a', capabilities: ['research'], allowedTools: ['search.web', 'ambiguous.tool'], handlers: { 'search.web': first, 'ambiguous.tool': first } },
      { id: 'source_b', capabilities: ['research'], allowedTools: ['ambiguous.tool'], handlers: { 'ambiguous.tool': second } },
      { id: 'source_denied', capabilities: ['payments'], allowedTools: ['restricted.tool'], deniedTools: ['restricted.tool'], handlers: { 'restricted.tool': first } },
    ]);
    const factory = createSpecialistFactory({ registry });
    expect(() => factory.spawn({ capability: 'research', tools: ['shell.exec'] })).toThrow(/not in the trusted catalog/);
    expect(() => factory.spawn({ capability: 'qa', tools: ['quality.verify'] })).toThrow(/Protected tool/);
    expect(() => factory.spawn({ capability: 'research', tools: ['ambiguous.tool'] })).toThrow(/ambiguous/);
    expect(() => factory.spawn({ capability: 'payments', tools: ['restricted.tool'] })).toThrow(/denied by the trusted registry/);
    const wideCatalog = Array.from({ length: 9 }, (_, index) => ({
      tool: 'safe.tool_' + index,
      handler: async () => ({ ok: true }),
    }));
    const wideFactory = createSpecialistFactory({ registry: createAgentRegistry([]), toolCatalog: wideCatalog });
    expect(() => wideFactory.spawn({ capability: 'research', tools: wideCatalog.map((entry) => entry.tool) }))
      .toThrow(/between 1 and 8 trusted tools/);
  });

  it('does not allow the factory to retire built-in specialists', () => {
    const registry = createAgentRegistry([{
      id: 'built_in_agent',
      capabilities: ['research'],
      allowedTools: ['search.web'],
      handlers: { 'search.web': async () => ({ ok: true }) },
    }]);
    const factory = createSpecialistFactory({ registry });
    expect(() => factory.retire('built_in_agent')).toThrow(/Only specialists created by this factory/);
    expect(factory.dispose()).toMatchObject({ disposed: 0, remaining: [] });
    expect(registry.get('built_in_agent')).not.toBeNull();
  });
});
