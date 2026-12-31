// control/tools/fleet.js
// Control Layer surface for the Multi-Agent Fleet.

import {
  getFleetStatus,
  planWithFleet,
  listAgents,
  getAgent,
  getAgentCount,
  getContinuousAgentsForScheduler,
  FLEET_EVENTS,
  emit,
} from '../../agents/fleet.js';
import { getFleetIntelligence, runFleetHealthCheck, runFleetEvaluation } from '../../agents/health.js';
import { getSecondBrainSnapshot, getRecentSignals, recordSignal } from '../../agents/memory.js';
import { runContinuousAgentTick } from '../../agents/cloudflare-continuous.js';
import { bootContinuousAgents } from '../../agents/boot-continuous.js';
import { isSchedulerRunning } from '../../scheduler/index.js';
import { recommendAgentsForObjective } from '../../orchestration/fleet-bridge.js';

export const fleetTools = {
  async 'fleet.status'(args = {}) {
    return { ok: true, ...getFleetStatus(), schedulerRunning: isSchedulerRunning(), schedulerMode: 'in-process' };
  },

  async 'fleet.list'(args = {}) {
    const agents = listAgents({
      type: args.type,
      continuous: args.continuous,
      status: args.status,
    });
    return {
      ok: true,
      count: agents.length,
      agents: agents.map((a) => ({
        id: a.id,
        name: a.name,
        type: a.type,
        status: a.status,
        continuous: a.continuous,
        priority: a.priority,
        schedule: a.schedule || null,
        capabilities: a.capabilities || [],
        lastRunAt: a.lastRunAt,
        runsTotal: a.runsTotal,
      })),
    };
  },

  async 'fleet.get'(args = {}) {
    const agent = getAgent(args.agentId || args.id);
    if (!agent) {
      const err = new Error('agent not found');
      err.status = 404;
      throw err;
    }
    return { ok: true, agent };
  },

  async 'fleet.count'(args = {}) {
    return { ok: true, ...getAgentCount() };
  },

  async 'fleet.plan'(args = {}) {
    const plan = planWithFleet({
      goal: args.goal || args.objective,
      capability: args.capability,
      preferredAgentId: args.agentId || args.preferredAgentId,
    });
    return { ok: true, plan };
  },

  async 'fleet.continuous'(args = {}) {
    const status = getFleetStatus();
    const continuous = status.agents.filter((agent) => agent.continuous && agent.schedule);
    return {
      ok: true,
      count: continuous.length,
      schedulerRunning: isSchedulerRunning(),
      healthyCount: status.continuousHealthy,
      neverRunCount: status.continuousNeverRun,
      failedCount: status.continuousFailed,
      agents: continuous.map((agent) => ({
        id: agent.id,
        name: agent.name,
        schedule: agent.schedule,
        priority: agent.priority,
        status: agent.status,
        operational: agent.operational,
        executionState: agent.executionState,
        lastRunAt: agent.lastRunAt,
        runsTotal: agent.runsTotal,
        consecutiveFailures: agent.consecutiveFailures,
      })),
    };
  },

  async 'fleet.boot'(args = {}) {
    const result = bootContinuousAgents({ timezone: args.timezone });
    return { ok: true, ...result };
  },

  async 'fleet.health'(args = {}) {
    const report = runFleetHealthCheck({ schedulerRunning: isSchedulerRunning() });
    return { ok: true, report };
  },

  async 'fleet.evaluate'(args = {}) {
    const evaluation = runFleetEvaluation({ limit: args.limit || 20 });
    return { ok: true, evaluation };
  },

  async 'fleet.intelligence'(args = {}) {
    return { ok: true, ...getFleetIntelligence() };
  },

  async 'fleet.memory'(args = {}) {
    return {
      ok: true,
      secondBrain: getSecondBrainSnapshot(),
      recentSignals: getRecentSignals({ type: args.type, limit: args.limit || 20 }),
    };
  },

  async 'fleet.tick'(args = {}) {
    const agentId = args.agentId || args.id;
    if (!agentId) {
      const err = new Error('agentId required');
      err.status = 400;
      throw err;
    }
    const result = await runContinuousAgentTick(agentId, args.context || {});
    return { ok: result.ok, ...result };
  },

  async 'fleet.recommend'(args = {}) {
    const recommendation = recommendAgentsForObjective(args.goal || args.objective || '');
    return { ok: true, recommendation };
  },
};
