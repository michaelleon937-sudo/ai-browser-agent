import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ kv: new Map(), tasks: new Map(), agents: [], sequence: 0 }));

vi.mock('../../database/index.js', () => ({
  kv: {
    get: (key) => state.kv.get(key),
    set: (key, value) => state.kv.set(key, value),
    delete: (key) => state.kv.delete(key),
  },
  getDb: vi.fn(() => ({ prepare: vi.fn(() => ({ run: vi.fn(), all: vi.fn(() => []) })) })),
  tasks: {
    list: vi.fn(({ limit = 100 } = {}) => [...state.tasks.values()].slice(0, limit)),
    create: vi.fn((input) => {
      const row = { id: `fleet-task-${++state.sequence}`, name: input.name, goal: input.goal, cron_expression: input.cronExpression, timezone: input.timezone, metadata_json: JSON.stringify(input.metadata || {}), status: 'idle', created_at: new Date(state.sequence).toISOString() };
      state.tasks.set(row.id, row);
      return row;
    }),
    update: vi.fn((id, fields = {}) => {
      const current = state.tasks.get(id);
      if (!current) return null;
      const next = { ...current, name: fields.name ?? current.name, goal: fields.goal ?? current.goal, cron_expression: fields.cronExpression !== undefined ? fields.cronExpression : current.cron_expression, timezone: fields.timezone !== undefined ? fields.timezone : current.timezone, next_run_at: fields.nextRunAt !== undefined ? fields.nextRunAt : current.next_run_at, metadata_json: fields.metadata !== undefined ? JSON.stringify(fields.metadata) : current.metadata_json };
      state.tasks.set(id, next);
      return next;
    }),
    setNextRun: vi.fn((id, nextRunAt) => {
      const current = state.tasks.get(id);
      if (current) state.tasks.set(id, { ...current, next_run_at: nextRunAt });
    }),
  },
}));

vi.mock('../../scheduler/index.js', () => ({ computeNextRun: vi.fn(() => '2026-12-22T06:00:00.000Z') }));
vi.mock('../../agents/fleet.js', () => ({
  getContinuousAgentsForScheduler: () => state.agents,
  setAgentStatus: vi.fn(),
  AGENT_STATUS: { IDLE: 'idle' },
}));

import { bootContinuousAgents, getTaskIdForFleetAgent, listBootedFleetTasks } from '../../agents/boot-continuous.js';
import { recordSignal, getRecentSignals } from '../../agents/memory.js';
import { MCP_TOOL_DEFINITIONS } from '../../mcp/tools.js';
import { isAllowedTool } from '../../control/policy.js';
import { AGENT_TYPES, getAgentCount, setAgentStatus } from '../../agents/registry.js';

describe('multi-agent fleet runtime', () => {
  beforeEach(() => {
    state.kv.clear();
    state.tasks.clear();
    state.sequence = 0;
    state.agents = [
      { id: 'mon-test-news', name: 'News Monitor', type: 'continuous', description: 'Research test news', capabilities: ['research'], schedule: '0 * * * *', continuous: true, priority: 4 },
      { id: 'crm-test-churn', name: 'Churn Monitor', type: 'passive', description: 'Client health', capabilities: ['crm'], schedule: '0 9 * * 1', continuous: true, priority: 5 },
    ];
  });

  it('registers scheduled agents once across repeated boots', () => {
    const first = bootContinuousAgents();
    const second = bootContinuousAgents();
    expect(first.registered).toBe(2);
    expect(second.registered).toBe(2);
    expect([...state.tasks.values()]).toHaveLength(2);
    expect(second.results.every((item) => item.action === 'refreshed')).toBe(true);
    expect(getTaskIdForFleetAgent('mon-test-news')).toBeTruthy();
    expect(listBootedFleetTasks()).toHaveLength(2);
  });

  it('disables duplicate fleet schedules without deleting task history', () => {
    state.tasks.set('old-task', { id: 'old-task', status: 'idle', created_at: '2026-01-01T00:00:00.000Z', metadata_json: JSON.stringify({ fleetAgentId: 'mon-test-news', source: 'agents/boot-continuous' }) });
    state.tasks.set('duplicate-task', { id: 'duplicate-task', status: 'idle', created_at: '2026-01-02T00:00:00.000Z', metadata_json: JSON.stringify({ fleetAgentId: 'mon-test-news', source: 'agents/boot-continuous' }) });
    const result = bootContinuousAgents();
    expect(result.duplicatesDisabled).toBe(1);
    expect(state.tasks.has('duplicate-task')).toBe(true);
    expect(state.tasks.get('duplicate-task').cron_expression).toBeNull();
  });

  it('round-trips and appends recent signals through the KV envelope', () => {
    recordSignal({ agentId: 'mon-test-news', type: 'news', summary: 'First signal' });
    recordSignal({ agentId: 'mon-test-news', type: 'news', summary: 'Second signal' });
    const recent = getRecentSignals({ type: 'news', limit: 10 });
    expect(recent).toHaveLength(2);
    expect(recent[0].summary).toBe('Second signal');
  });

  it('persists fleet runtime counters in the durable KV store', () => {
    setAgentStatus('mon-test-news', 'running', { lastRunAt: '2026-12-21T16:00:00.000Z' });
    expect(state.kv.get('fleet:runtime:mon-test-news')).toMatchObject({
      status: 'running',
      runsTotal: 1,
      lastRunAt: '2026-12-21T16:00:00.000Z',
    });
  });

  it('loads the expanded agent registry without a circular import', () => {
    expect(AGENT_TYPES.CONTINUOUS).toBe('continuous');
    expect(getAgentCount().total).toBeGreaterThanOrEqual(90);
  });

  it('exposes every fleet Control tool through MCP with an allowed mapping', () => {
    const fleet = MCP_TOOL_DEFINITIONS.filter((tool) => tool.controlName.startsWith('fleet.'));
    expect(fleet.map((tool) => tool.controlName).sort()).toEqual([
      'fleet.boot', 'fleet.continuous', 'fleet.count', 'fleet.evaluate', 'fleet.get', 'fleet.health',
      'fleet.intelligence', 'fleet.list', 'fleet.memory', 'fleet.plan', 'fleet.recommend', 'fleet.status', 'fleet.tick',
    ].sort());
    expect(fleet.every((tool) => isAllowedTool(tool.controlName))).toBe(true);
  });
});
