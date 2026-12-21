// safety/kill-switch.js
// Kill Switch + Circuit Breakers — disable agents/monitors instantly.

import { kv } from '../database/index.js';
import { setAgentStatus, AGENT_STATUS, getAgent, listAgents } from '../agents/registry.js';
import { recordSignal } from '../agents/memory.js';

const KILL_PREFIX = 'safety:kill:';
const CIRCUIT_PREFIX = 'safety:circuit:';

/**
 * Kill (disable) a single agent.
 */
export function killAgent(agentId, { reason = 'manual_kill', operatorId = 'system' } = {}) {
  const agent = getAgent(agentId);
  if (!agent) return { ok: false, error: 'agent not found' };
  setAgentStatus(agentId, AGENT_STATUS.DISABLED);
  const record = {
    agentId,
    reason,
    operatorId,
    at: new Date().toISOString(),
  };
  kv.set(`${KILL_PREFIX}${agentId}`, record);
  recordSignal({
    agentId: 'sys-health',
    type: 'health',
    summary: `Agent killed: ${agentId} (${reason})`,
    data: record,
    severity: 'warn',
  });
  return { ok: true, ...record };
}

/**
 * Revive a killed agent.
 */
export function reviveAgent(agentId, { operatorId = 'system' } = {}) {
  kv.delete(`${KILL_PREFIX}${agentId}`);
  setAgentStatus(agentId, AGENT_STATUS.IDLE);
  // reset circuit
  kv.delete(`${CIRCUIT_PREFIX}${agentId}`);
  return { ok: true, agentId, revivedAt: new Date().toISOString(), operatorId };
}

export function isAgentKilled(agentId) {
  return Boolean(kv.get(`${KILL_PREFIX}${agentId}`));
}

export function listKilledAgents() {
  return listAgents()
    .filter((a) => a.status === AGENT_STATUS.DISABLED || isAgentKilled(a.id))
    .map((a) => ({ id: a.id, name: a.name, kill: kv.get(`${KILL_PREFIX}${a.id}`) }));
}

/**
 * Global kill — pause all continuous agents.
 */
export function killAllContinuous({ reason = 'global_kill', operatorId = 'system' } = {}) {
  const continuous = listAgents({ continuous: true });
  const results = continuous.map((a) => killAgent(a.id, { reason, operatorId }));
  kv.set('safety:kill:global', { reason, operatorId, at: new Date().toISOString(), count: results.length });
  return { ok: true, killed: results.length, results };
}

export function clearGlobalKill() {
  kv.delete('safety:kill:global');
  return { ok: true };
}

export function isGlobalKillActive() {
  return Boolean(kv.get('safety:kill:global'));
}

/**
 * Circuit breaker: open after N consecutive failures.
 */
export function recordCircuitFailure(agentId, { threshold = 5 } = {}) {
  const key = `${CIRCUIT_PREFIX}${agentId}`;
  const state = kv.get(key) || { failures: 0, open: false };
  state.failures += 1;
  state.lastFailureAt = new Date().toISOString();
  if (state.failures >= threshold) {
    state.open = true;
    state.openedAt = state.lastFailureAt;
    setAgentStatus(agentId, AGENT_STATUS.ERROR);
    recordSignal({
      agentId: 'sys-health',
      type: 'health',
      summary: `Circuit OPEN for ${agentId} after ${state.failures} failures`,
      data: state,
      severity: 'error',
    });
  }
  kv.set(key, state);
  return state;
}

export function recordCircuitSuccess(agentId) {
  const key = `${CIRCUIT_PREFIX}${agentId}`;
  kv.set(key, { failures: 0, open: false, lastSuccessAt: new Date().toISOString() });
}

export function isCircuitOpen(agentId) {
  const state = kv.get(`${CIRCUIT_PREFIX}${agentId}`);
  return Boolean(state?.open);
}

export function getCircuitState(agentId) {
  return kv.get(`${CIRCUIT_PREFIX}${agentId}`) || { failures: 0, open: false };
}

/** Guard before running any agent work */
export function assertAgentRunnable(agentId) {
  if (isGlobalKillActive()) {
    const err = new Error('Global kill switch is active');
    err.status = 503;
    err.code = 'GLOBAL_KILL';
    throw err;
  }
  if (isAgentKilled(agentId)) {
    const err = new Error(`Agent ${agentId} is killed/disabled`);
    err.status = 503;
    err.code = 'AGENT_KILLED';
    throw err;
  }
  if (isCircuitOpen(agentId)) {
    const err = new Error(`Circuit breaker OPEN for agent ${agentId}`);
    err.status = 503;
    err.code = 'CIRCUIT_OPEN';
    throw err;
  }
  return true;
}
