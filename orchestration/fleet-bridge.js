// orchestration/fleet-bridge.js
// Bridges the existing Supervisor with the Multi-Agent Fleet + Swarm Intelligence.

import { planWithFleet, listAgents, findAgentsForCapability, emit, FLEET_EVENTS } from '../agents/fleet.js';
import { getSecondBrainSnapshot, recordSignal } from '../agents/memory.js';
import { CAPABILITIES } from './capabilities.js';
import { suggestPathForGoal } from '../agents/handoff-graph.js';
import { runDebateCycle } from '../agents/critique.js';
import { recordTrajectory } from '../agents/learning/trajectory.js';
import { pickStrategy, recordStrategyOutcome } from '../agents/learning/strategy.js';
import { applyConfidenceToJourney, combineConfidences } from '../agents/learning/confidence.js';

/**
 * Enrich a supervisor plan with fleet agent assignments + optional swarm path/debate.
 */
export function enrichPlanWithFleet(plan, { goal, classification, journeyId, runSwarmDebate = true } = {}) {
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

  let swarm = null;
  try {
    const path = suggestPathForGoal(goal || plan.goal || '');
    let debate = null;
    if (runSwarmDebate) {
      debate = runDebateCycle({
        journeyId: journeyId || plan.planId,
        plan: {
          goal: goal || plan.goal,
          capabilities: plan.capabilities,
          steps: plan.steps,
          confidence: plan.confidence,
        },
        context: { goal, classification },
      });
    }
    swarm = {
      path,
      debate: debate
        ? {
            debateId: debate.debateId,
            decision: debate.judgement?.decision,
            confidence: debate.judgement?.confidence,
            issues: debate.critique?.issues?.length || 0,
          }
        : null,
      finalCapabilities: debate?.finalPlan?.capabilities || plan.capabilities,
    };

    // If debate revised capabilities, merge
    if (debate?.finalPlan?.capabilities?.length) {
      plan = {
        ...plan,
        capabilities: debate.finalPlan.capabilities,
        steps: debate.finalPlan.steps || plan.steps,
        swarmRevised: true,
      };
    }
  } catch (err) {
    swarm = { error: err.message };
  }

  // Attach recommended strategies per capability
  const strategies = {};
  for (const cap of plan.capabilities || []) {
    try {
      strategies[cap] = pickStrategy(cap);
    } catch {}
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
    swarm,
    strategies,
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

  // Strategy outcome signal (lightweight success marker)
  try {
    if (result?.ok !== false) {
      recordStrategyOutcome({
        capability,
        strategyId: context?.strategies?.[capability]?.id || `${capability}-default`,
        success: true,
        score: result?.score ?? 0.8,
      });
    }
  } catch {}
}

/**
 * Call when a journey completes to store trajectory for learning.
 */
export function recordJourneyLearning({
  journeyId,
  goal,
  classification,
  plan,
  success,
  score,
  durationMs,
} = {}) {
  try {
    return recordTrajectory({
      journeyId,
      goal,
      classification: classification?.classification || classification,
      capabilities: plan?.capabilities || [],
      agentSequence: plan?.fleet?.recommendedSequence || plan?.swarm?.path?.agentIds || [],
      success: Boolean(success),
      score,
      durationMs,
      metadata: {
        swarmDecision: plan?.swarm?.debate?.decision || null,
        primaryAgent: plan?.fleet?.primaryAgent?.id || null,
      },
    });
  } catch (err) {
    return { error: err.message };
  }
}

/**
 * Recommend which fleet agents to wake for a given objective.
 */
export function recommendAgentsForObjective(objective = '') {
  const plan = planWithFleet({ goal: objective });
  const path = suggestPathForGoal(objective);
  return {
    objective,
    primary: plan.primaryAgent,
    sequence: plan.recommendedSequence,
    supporting: plan.supportingAgents,
    swarmPath: path,
  };
}
