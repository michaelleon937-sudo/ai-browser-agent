// orchestration/fleet-bridge.js
// Bridges the existing Supervisor with the new Multi-Agent Fleet.
// When planning or running a journey, prefer specialized agents from the registry.

import { planWithFleet, listAgents, findAgentsForCapability, emit, FLEET_EVENTS } from '../agents/fleet.js';
import { getSecondBrainSnapshot, recordSignal } from '../agents/memory.js';
import { CAPABILITIES } from './capabilities.js';

/**
 * Enrich a supervisor plan with fleet agent assignments.
 */
export function enrichPlanWithFleet(plan, { goal, classification } = {}) {
  if (!plan) return plan;

  const fleetPlan = planWithFleet({ goal: goal || plan.goal });
  const capabilityAgents = {};

  for (const cap of plan.capabilities || []) {
    const agents = findAgentsForCapability(cap);
    capabilityAgents[cap] = agents.slice(0, 3).map((a) => ({
      id: a.id,
      name: a.name,
      priority: a.priority,
    }));
  }

  return {
    ...plan,
    fleet: {
      primaryAgent: fleetPlan.primaryAgent,
      supportingAgents: fleetPlan.supportingAgents,
      recommendedSequence: fleetPlan.recommendedSequence,
      capabilityAgents,
      secondBrain: getSecondBrainSnapshot(),
    },
  };
}

/**
 * After a capability step succeeds, emit fleet events so continuous agents can react.
 */
export function notifyFleetAfterCapability({ capability, result, context } = {}) {
  if (!capability) return;

  if (capability === CAPABILITIES.RESEARCH || capability === CAPABILITIES.BROWSER) {
    emit(FLEET_EVENTS.NEWS_SIGNAL, {
      capability,
      summary: result?.summary || 'Research capability completed',
      context: { journeyId: context?.journeyId },
    });
  }

  if (capability === CAPABILITIES.SALES) {
    emit(FLEET_EVENTS.OPPORTUNITY_FOUND, {
      capability,
      summary: result?.opportunityDraft ? 'Opportunity draft created' : 'Sales step completed',
      data: result,
    });
    recordSignal({
      agentId: 'orchestrator-main',
      type: 'opportunity',
      summary: 'Sales capability produced opportunity signal',
      data: result || {},
      severity: 'info',
    });
  }

  if (capability === CAPABILITIES.CRM || capability === CAPABILITIES.RELATIONSHIP) {
    emit(FLEET_EVENTS.CLIENT_SIGNAL, {
      capability,
      summary: 'CRM / relationship step completed',
    });
  }
}

/**
 * Recommend which fleet agents to wake for a given objective.
 */
export function recommendAgentsForObjective(objective = '') {
  const plan = planWithFleet({ goal: objective });
  return {
    objective,
    primary: plan.primaryAgent,
    sequence: plan.recommendedSequence,
    supporting: plan.supportingAgents,
  };
}
