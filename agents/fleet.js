// agents/fleet.js
// Multi-Agent Fleet Manager + lightweight Event Bus + Continuous Runner.

import { nanoid } from 'nanoid';
import { classifyFleetAgent, summarizeFleetStatus } from './fleet-status.js';
import {
  listAgents as listRegistryAgents,
  getAgent as getRegistryAgent,
  getAgentCount as getRegistryCount,
  setAgentStatus,
  findAgentsForGoal as findRegistryForGoal,
  findAgentsForCapability as findRegistryForCapability,
  AGENT_TYPES,
  AGENT_STATUS,
  AGENT_DEFINITIONS,
} from './registry.js';

// ─── Simple in-process Event Bus ───────────────────────────────────────────
const listeners = new Map();

export function on(eventName, handler) {
  if (!listeners.has(eventName)) listeners.set(eventName, new Set());
  listeners.get(eventName).add(handler);
  return () => listeners.get(eventName)?.delete(handler);
}

export function emit(eventName, payload = {}) {
  const handlers = listeners.get(eventName);
  if (!handlers) return;
  const event = { id: nanoid(8), name: eventName, at: new Date().toISOString(), ...payload };
  for (const h of handlers) {
    try {
      h(event);
    } catch (err) {
      console.error(`[fleet] event handler error for ${eventName}:`, err.message);
    }
  }
  const wild = listeners.get('*');
  if (wild) for (const h of wild) {
    try { h(event); } catch {}
  }
  return event;
}

function listDynamicAgentsSafe() {
  try {
    // lazy to avoid hard cycle at load time
    const { listDynamicAgents } = require('./../sdk/create-agent.js');
    return listDynamicAgents() || [];
  } catch {
    try {
      // ESM fallback via kv if module path differs
      return [];
    } catch {
      return [];
    }
  }
}

async function listDynamicAgentsAsync() {
  try {
    const mod = await import('../sdk/create-agent.js');
    return mod.listDynamicAgents() || [];
  } catch {
    return [];
  }
}

export function listAgents(filter = {}) {
  const base = listRegistryAgents(filter);
  // sync path: dynamic agents may be empty until async merge; registry is source of truth at boot
  return base;
}

export function getAgent(agentId) {
  return getRegistryAgent(agentId);
}

export function getAgentCount() {
  return getRegistryCount();
}

export function findAgentsForGoal(goal) {
  return findRegistryForGoal(goal);
}

export function findAgentsForCapability(capability) {
  return findRegistryForCapability(capability);
}

export function getFleetStatus() {
  const counts = getAgentCount();
  const agents = listAgents();
  const summary = summarizeFleetStatus(agents);
  return {
    ok: true,
    totalAgents: counts.total,
    // activeAgents means verified operational agents, not merely configured definitions.
    activeAgents: summary.operationalAgents,
    configuredActiveAgents: counts.active,
    continuousAgents: counts.continuous,
    orchestrators: counts.orchestrators,
    currentlyRunning: summary.runningAgents,
    ...summary,
    agents: agents.map((agent) => {
      const runtime = classifyFleetAgent(agent);
      return {
        id: agent.id,
        name: agent.name,
        type: agent.type,
        status: agent.status,
        continuous: agent.continuous,
        schedule: agent.schedule || null,
        lastRunAt: agent.lastRunAt,
        updatedAt: agent.updatedAt || null,
        runsTotal: agent.runsTotal,
        errorCount: agent.errorCount,
        consecutiveFailures: agent.consecutiveFailures || 0,
        priority: agent.priority,
        operational: runtime.operational,
        executionState: runtime.executionState,
      };
    }),
  };
}

export function planWithFleet({ goal, capability, preferredAgentId } = {}) {
  let candidates = [];

  if (preferredAgentId) {
    const a = getAgent(preferredAgentId);
    if (a) candidates = [a];
  } else if (capability) {
    candidates = findAgentsForCapability(capability);
  } else if (goal) {
    candidates = findAgentsForGoal(goal);
  }

  const orchestrator = getAgent('orchestrator-main');
  if (orchestrator && !candidates.find((c) => c.id === 'orchestrator-main')) {
    candidates.push(orchestrator);
  }

  const primary = candidates[0] || null;

  return {
    planId: nanoid(10),
    goal: goal || null,
    capability: capability || null,
    primaryAgent: primary ? { id: primary.id, name: primary.name, type: primary.type } : null,
    supportingAgents: candidates.slice(1, 5).map((a) => ({ id: a.id, name: a.name, type: a.type })),
    recommendedSequence: candidates.slice(0, 6).map((a) => a.id),
    createdAt: new Date().toISOString(),
  };
}

export function markAgentRunning(agentId) {
  return setAgentStatus(agentId, AGENT_STATUS.RUNNING, { lastRunAt: new Date().toISOString() });
}

export function markAgentIdle(agentId, result = null) {
  return setAgentStatus(agentId, AGENT_STATUS.IDLE, {
    lastRunAt: new Date().toISOString(),
    lastResult: result,
  });
}

export function markAgentError(agentId, errorMessage) {
  return setAgentStatus(agentId, AGENT_STATUS.ERROR, {
    lastRunAt: new Date().toISOString(),
    lastResult: { error: errorMessage },
  });
}

export function getContinuousAgentsForScheduler() {
  return listAgents({ continuous: true }).filter((a) => a.schedule);
}

export const FLEET_EVENTS = Object.freeze({
  AGENT_STARTED: 'agent.started',
  AGENT_FINISHED: 'agent.finished',
  AGENT_FAILED: 'agent.failed',
  JOURNEY_PLANNED: 'journey.planned',
  JOURNEY_COMPLETED: 'journey.completed',
  MONITOR_ALERT: 'monitor.alert',
  OPPORTUNITY_FOUND: 'opportunity.found',
  CLIENT_SIGNAL: 'client.signal',
  NEWS_SIGNAL: 'news.signal',
  TRIGGER_AGENT: 'trigger.agent',
});

on(FLEET_EVENTS.MONITOR_ALERT, (event) => {
  console.log(`[fleet] MONITOR_ALERT from ${event.agentId || 'unknown'}:`, event.summary || event);
});

on(FLEET_EVENTS.OPPORTUNITY_FOUND, (event) => {
  console.log(`[fleet] OPPORTUNITY_FOUND:`, event.summary || event);
});

export {
  setAgentStatus,
  AGENT_TYPES,
  AGENT_STATUS,
  AGENT_DEFINITIONS,
};
