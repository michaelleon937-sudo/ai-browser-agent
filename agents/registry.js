// agents/registry.js
// Multi-Agent Fleet Registry — single source of truth for all specialized and continuous agents.
// Designed to scale to 90+ agents (Leo Gujis style) while remaining controllable via Control Layer + Supervisor.

import { AGENT_TYPES, AGENT_STATUS } from './constants.js';
import { AGENT_DEFINITIONS } from './catalogue.js';
import { kv } from '../database/index.js';

export { AGENT_TYPES, AGENT_STATUS, AGENT_DEFINITIONS };
// Runtime state is cached in-process and persisted across restarts in SQLite KV.
const runtimeState = new Map();
const RUNTIME_PREFIX = 'fleet:runtime:';

function persistRuntime(agentId, runtime) {
  try {
    kv.set(`${RUNTIME_PREFIX}${agentId}`, {
      status: runtime.status,
      lastRunAt: runtime.lastRunAt,
      errorCount: runtime.errorCount,
      runsTotal: runtime.runsTotal,
      consecutiveFailures: runtime.consecutiveFailures,
      updatedAt: runtime.updatedAt || new Date().toISOString(),
    });
  } catch (err) {
    console.warn(`[fleet] runtime state persistence unavailable for ${agentId}:`, err?.message || err);
  }
}

function ensureRuntime(agentId) {
  if (!runtimeState.has(agentId)) {
    let persisted = {};
    try { persisted = kv.get(`${RUNTIME_PREFIX}${agentId}`) || {}; } catch { /* DB may not be initialized yet */ }
    runtimeState.set(agentId, {
      status: persisted.status || AGENT_STATUS.IDLE,
      lastRunAt: persisted.lastRunAt || null,
      lastResult: null,
      errorCount: Number(persisted.errorCount) || 0,
      runsTotal: Number(persisted.runsTotal) || 0,
      consecutiveFailures: Number(persisted.consecutiveFailures) || 0,
      updatedAt: persisted.updatedAt || persisted.lastRunAt || null,
    });
  }
  return runtimeState.get(agentId);
}

/**
 * List all registered agents with current runtime status.
 */
export function listAgents({ type, continuous, status } = {}) {
  return AGENT_DEFINITIONS
    .filter((a) => {
      if (type && a.type !== type) return false;
      if (continuous !== undefined && Boolean(a.continuous) !== continuous) return false;
      return true;
    })
    .map((def) => {
      const rt = ensureRuntime(def.id);
      return {
        ...def,
        status: rt.status,
        lastRunAt: rt.lastRunAt,
        runsTotal: rt.runsTotal,
        errorCount: rt.errorCount,
        consecutiveFailures: rt.consecutiveFailures,
        updatedAt: rt.updatedAt,
      };
    })
    .filter((a) => !status || a.status === status);
}

export function getAgent(agentId) {
  const def = AGENT_DEFINITIONS.find((a) => a.id === agentId);
  if (!def) return null;
  const rt = ensureRuntime(agentId);
  return { ...def, ...rt };
}

export function getAgentCount() {
  return {
    total: AGENT_DEFINITIONS.length,
    active: AGENT_DEFINITIONS.filter((a) => a.type === AGENT_TYPES.ACTIVE).length,
    continuous: AGENT_DEFINITIONS.filter((a) => a.continuous).length,
    orchestrators: AGENT_DEFINITIONS.filter((a) => a.type === AGENT_TYPES.ORCHESTRATOR).length,
  };
}

export function setAgentStatus(agentId, status, extra = {}) {
  const rt = ensureRuntime(agentId);
  rt.status = status;
  if (extra.lastRunAt) rt.lastRunAt = extra.lastRunAt;
  if (extra.lastResult !== undefined) rt.lastResult = extra.lastResult;
  if (status === AGENT_STATUS.ERROR) {
    rt.errorCount += 1;
    rt.consecutiveFailures += 1;
  } else if (status === AGENT_STATUS.IDLE || status === AGENT_STATUS.RUNNING) {
    rt.consecutiveFailures = 0;
  }
  if (status === AGENT_STATUS.RUNNING) rt.runsTotal += 1;
  rt.updatedAt = new Date().toISOString();
  persistRuntime(agentId, rt);
  return rt;
}

/**
 * Find agents that can handle a given capability or goal.
 */
export function findAgentsForCapability(capability) {
  return listAgents().filter((a) => (a.capabilities || []).includes(capability));
}

export function findAgentsForGoal(goal = '') {
  const g = String(goal).toLowerCase();
  return listAgents().filter((a) => {
    if (a.capabilities?.some((c) => g.includes(c))) return true;
    if (a.description?.toLowerCase().includes(g.slice(0, 40))) return true;
    return false;
  }).sort((a, b) => (b.priority || 0) - (a.priority || 0));
}

export { AGENT_DEFINITIONS as ALL_AGENTS };
