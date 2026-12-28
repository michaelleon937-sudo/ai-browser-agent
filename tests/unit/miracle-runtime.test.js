import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../database/index.js', () => {
  const kvStore = new Map();
  return {
    kv: {
      get: (key) => kvStore.get(key),
      set: (key, value) => kvStore.set(key, value),
      delete: (key) => kvStore.delete(key),
    },
  };
});

import { buildAutoProposal } from '../../miracle/auto-proposal.js';
import { executeBrowserHeal } from '../../miracle/self-healing-browser.js';
import { fallbackChain, invokeRoutedModel, providerAvailability } from '../../miracle/model-router.js';
import { ingestNexoraOpportunity } from '../../miracle/opportunity-radar.js';
import { executeAgentDryRun, validateFleetContracts } from '../../agents/execution-contract.js';

describe('miracle runtime contracts', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('imports the fleet without a registry cycle and rejects incomplete contracts', () => {
    const report = validateFleetContracts();
    expect(report.incomplete).toEqual([]);
    expect(report.duplicates).toEqual([]);
    expect(report.total).toBeGreaterThanOrEqual(90);
    expect(report.ok).toBe(true);
  });

  it('dry-runs a registered agent without external side effects and rejects unknown agents', async () => {
    const ran = await executeAgentDryRun({ agentId: 'browser-core', input: { goal: 'inspect a page' } });
    expect(ran.status).toBe('dry_run_completed');
    expect(ran.externalSideEffects).toBe(false);
    expect(ran.mode).toBe('dry_run');
    const missing = await executeAgentDryRun({ agentId: 'not-a-real-agent', input: {} });
    expect(missing.status).toBe('unknown_agent');
    const killed = await executeAgentDryRun({ agentId: 'browser-core', input: {}, killed: true });
    expect(killed.status).toBe('killed');
  });

  it('does not treat the routing table as proof a model can be called', async () => {
    expect(providerAvailability({})).toEqual({ 'workers-ai': false, openai: false, anthropic: false });
    const blocked = await invokeRoutedModel({
      taskType: 'planning',
      prompt: 'Plan the next Preview step',
      env: {},
      availability: { 'workers-ai': false, openai: false, anthropic: false },
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.status).toBe('unavailable');
    expect(blocked.text).toBeUndefined();
  });

  it('falls back after a provider failure and enforces the budget', async () => {
    const chain = fallbackChain('planning', { availability: { openai: true, 'workers-ai': true, anthropic: false } });
    expect(chain.selected).toBe('openai');
    expect(chain.viable).toContain('workers-ai');

    const calls = [];
    const result = await invokeRoutedModel({
      taskType: 'planning',
      prompt: 'Summarise the supplied evidence only.',
      availability: { openai: true, 'workers-ai': true, anthropic: false },
      maxCostUsd: 1,
      tokensInput: 10,
      tokensOutput: 10,
      invoke: async ({ provider }) => {
        calls.push(provider);
        if (provider === 'openai') return { ok: false, error: 'overloaded' };
        return { ok: true, text: 'Evidence summary', model: 'workers-ai-fallback' };
      },
    });
    expect(result.ok).toBe(true);
    expect(result.fellBack).toBe(true);
    expect(result.provider).toBe('workers-ai');
    expect(calls).toEqual(['openai', 'workers-ai']);

    const overBudget = await invokeRoutedModel({
      taskType: 'planning',
      prompt: 'x'.repeat(4000),
      availability: { openai: true },
      maxCostUsd: 0,
      tokensOutput: 2000,
    });
    expect(overBudget.status).toBe('budget_exceeded');
  });

  it('stops browser healing on unsafe pages, uncertainty, and recovers only a validated locator', async () => {
    const unsafe = await executeBrowserHeal({ error: 'CAPTCHA challenge', page: { tryLocator: async () => ({ ok: true, state: {} }) } });
    expect(unsafe.status).toBe('stopped_unsafe');

    const uncertain = await executeBrowserHeal({
      error: 'selector #missing not found',
      failedSelector: '#missing',
      testId: 'submit',
      page: { tryLocator: async () => ({ ok: true, state: { ready: false } }) },
      validate: async () => ({ ok: false, uncertain: true, reason: 'page changed' }),
    });
    expect(uncertain.status).toBe('stopped_uncertain');
    expect(uncertain.attempts).toHaveLength(1);

    const recovered = await executeBrowserHeal({
      error: 'selector #missing not found',
      failedSelector: '#missing',
      testId: 'submit',
      page: {
        tryLocator: async (locator) => ({ ok: locator.type === 'testid', state: { ready: locator.type === 'testid' } }),
      },
      validate: async (state) => ({ ok: state.ready === true }),
    });
    expect(recovered.status).toBe('recovered');
    expect(recovered.attempts.at(-1).ok).toBe(true);
  });

  it('labels proposal gaps as hypotheses unless observed evidence is supplied and blocks external delivery', () => {
    const hypothesis = buildAutoProposal({ url: 'https://example.co.tz' });
    expect(hypothesis.evidenceClass).toBe('hypothesis');
    expect(hypothesis.proposalDraft.externalDelivery).toBe('blocked_pending_approval');
    expect(hypothesis.proposalDraft.requiresHumanApproval).toBe(true);

    const observed = buildAutoProposal({
      url: 'https://example.co.tz',
      extracted: { observedProblems: ['Hero image has no text alternative'] },
    });
    expect(observed.evidenceClass).toBe('observed');
    expect(observed.identifiedProblems).toEqual(['Hero image has no text alternative']);
  });

  it('rejects an invalid opportunity deadline and lowers priority when the deadline has passed', () => {
    expect(() => ingestNexoraOpportunity({
      externalId: 'bad-deadline',
      title: 'Expired tender',
      deadline: 'not-a-date',
    })).toThrow(/deadline/);

    const expired = ingestNexoraOpportunity({
      externalId: 'old-tender',
      title: 'Closed tender',
      deadline: '2000-01-01T00:00:00.000Z',
      priority: 9,
      evidenceUrls: ['https://example.com/tender'],
    });
    expect(expired.opportunity.deadlineExpired).toBe(true);
    expect(expired.opportunity.priority).toBe(2);
    expect(expired.opportunity.eligibility).toBe('expired');
  });
});
