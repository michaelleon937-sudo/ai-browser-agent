// agents/fleet.js
// Multi-Agent Fleet Manager + lightweight Event Bus + Continuous Runner.
// Orchestrates  the registry, triggers specialized agents, and keeps continuous agents alive.

import { nanoid } from 'nanoid';
import {
  listAgents,
  getAgent,
  getAgentCount,
  setAgentStatus,
  findAgentsForGoal,
  findAgentsForCapability,
  AGENT_TYPES,
  AGENT_STATUS,
  AGENT_DEFINITIONS,
} from './registry.js';

// ─── Simple in-process Event Bus ───────────────────────────────────────────
const listeners = new Map(); // eventName -> Set of handlers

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
  // also emit wildcard
  const wild = listeners.get('*');
  if (wild) for (const h of wild) {
    try { h(event); } catch {}
  }
  return event;
}

// ─── Fleet status ──────────────────────────────────────────────────────────
export function getFleetStatus() {
  const counts = getAgentCount();
  const agents = listAgents();
  const running = agents.filter((a) => a.status === AGENT_STATUS.RUNNING).length;
  const continuous = agents.filter((a) => a.continuous);
  const continuousRunning = continuous.filter((a) => a.status === AGENT_STATUS.RUNNING || a.status === AGENT_STATUS.IDLE).length;

  return {
    ok: true,
    totalAgents: counts.total,
    activeAgents: counts.active,
    continuousAgents: counts.continuous,
    orchestrators: counts.orchestrators,
    currentlyRunning: running,
    continuousHealthy: continuousRunning,
    agents: agents.map((a) => ({
      id: a.id,
      name: a.name,
      type: a.type,
      status: a.status,
      continuous: a.continuous,
      lastRunAt: a.lastRunAt,
      runsTotal: a.runsTotal,
      priority: a.priority,
    })),
  };
}

// ─── Trigger a specialized agent ───────────────────────────────────────────
/**
 * High-level entry: given a goal or capability, pick the best agent(s) and prepare a plan.
 * Does not auto-execute side-effecting work — returns a plan the Supervisor / Control can run.
 */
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

  // Always include orchestrator as fallback / coordinator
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

/**
 * Mark agent as running / finished (used by Control / Supervisor / Scheduler).
 */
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

// ─── Continuous Agent Runner (hooks into existing scheduler) ───────────────
/**
 * Returns continuous agents that should be scheduled via the existing tasks/scheduler system.
 * Call this at boot or when expanding the fleet to ensure continuous agents are registered as scheduled tasks.
 */
export function getContinuousAgentsForScheduler() {
  return listAgents({ continuous: true }).filter((a) => a.schedule);
}

/**
 * Event names used across the fleet.
 */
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

// Default listeners (can be extended)
on(FLEET_EVENTS.MONITOR_ALERT, (event) => {
  console.log(`[fleet] MONITOR_ALERT from ${event.agentId || 'unknown'}:`, event.summary || event);
  // Future: emit TRIGGER_AGENT for research or outreach agents
});

on(FLEET_EVENTS.OPPORTUNITY_FOUND, (event) => {
  console.log(`[fleet] OPPORTUNITY_FOUND:`, event.summary || event);
  // Future: wake sales / proposal agents
});

export {
  listAgents,
  getAgent,
  getAgentCount,
  findAgentsForGoal,
  findAgentsForCapability,
  AGENT_TYPES,
  AGENT_STATUS,
};
