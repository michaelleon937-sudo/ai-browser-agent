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

export const fleetTools = {
  async 'fleet.status'(args = {}) {
    return { ok: true, ...getFleetStatus() };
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
    const continuous = getContinuousAgentsForScheduler();
    return {
      ok: true,
      count: continuous.length,
      agents: continuous.map((a) => ({
        id: a.id,
        name: a.name,
        schedule: a.schedule,
        priority: a.priority,
        status: a.status,
      })),
    };
  },
};
