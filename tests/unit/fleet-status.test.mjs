import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyFleetAgent, summarizeFleetStatus } from '../../agents/fleet-status.js';

test('configured agents are not operational before a verified run', () => {
  const result = classifyFleetAgent({ id: 'a', status: 'idle', runsTotal: 0, lastRunAt: null });
  assert.equal(result.operational, false);
  assert.equal(result.executionState, 'configured');
});

test('only executed, non-failed scheduled agents count as healthy', () => {
  const now = Date.parse('2026-12-31T12:00:00Z');
  const agents = [
    { id: 'healthy', type: 'active', continuous: true, schedule: '*/30 * * * *', status: 'idle', runsTotal: 2, lastRunAt: '2026-12-31T11:30:00Z', updatedAt: '2026-12-31T11:30:00Z' },
    { id: 'never', type: 'active', continuous: true, schedule: '0 * * * *', status: 'idle', runsTotal: 0, lastRunAt: null },
    { id: 'failed', type: 'active', continuous: true, schedule: '0 */2 * * *', status: 'error', runsTotal: 1, lastRunAt: '2026-12-31T10:00:00Z', consecutiveFailures: 1 },
    { id: 'manual', type: 'active', continuous: false, status: 'idle', runsTotal: 0, lastRunAt: null },
  ];
  const summary = summarizeFleetStatus(agents, now);
  assert.equal(summary.configuredAgents, 4);
  assert.equal(summary.scheduledAgents, 3);
  assert.equal(summary.continuousHealthy, 1);
  assert.equal(summary.continuousNeverRun, 1);
  assert.equal(summary.continuousFailed, 1);
  assert.equal(summary.operationalAgents, 1);
  assert.equal(summary.neverRunAgents, 2);
});

test('stale RUNNING agents are degraded rather than operational', () => {
  const now = Date.parse('2026-12-31T12:00:00Z');
  const result = classifyFleetAgent({
    status: 'running',
    runsTotal: 1,
    lastRunAt: '2026-12-31T10:00:00Z',
    updatedAt: '2026-12-31T10:00:00Z',
  }, now);
  assert.equal(result.staleRunning, true);
  assert.equal(result.operational, false);
  assert.equal(result.executionState, 'stale');
});
