// control/tools/swarm.js
// Control Layer tools for Swarm Intelligence + Self-Improving Learning.

import { planWithSwarm, runDebateCycle, getJourneyMessages, scratchpadContext, suggestPathForGoal, getScratchpad } from '../../agents/swarm.js';
import {
  recordTrajectory,
  listSuccessfulTrajectories,
  suggestPatternForGoal,
  pickStrategy,
  listStrategies,
  recordStrategyOutcome,
  calibrateAction,
  applyConfidenceToJourney,
  recommendRecovery,
  recordFailureEvent,
  getFailureStats,
} from '../../agents/learning/index.js';

export const swarmTools = {
  async 'swarm.plan'(args = {}) {
    const journeyId = args.journeyId || null;
    const result = planWithSwarm({
      goal: args.goal || args.objective || '',
      journeyId,
      confidence: args.confidence != null ? Number(args.confidence) : 0.6,
    });
    return { ok: true, ...result };
  },

  async 'swarm.debate'(args = {}) {
    const debate = runDebateCycle({
      journeyId: args.journeyId,
      plan: args.plan || { goal: args.goal, capabilities: args.capabilities || [] },
      context: { goal: args.goal },
      proposerAgentId: args.proposerAgentId,
      criticAgentId: args.criticAgentId,
      judgeAgentId: args.judgeAgentId,
    });
    return { ok: true, debate };
  },

  async 'swarm.path'(args = {}) {
    const path = suggestPathForGoal(args.goal || '');
    return { ok: true, path };
  },

  async 'swarm.messages'(args = {}) {
    if (!args.journeyId) {
      const err = new Error('journeyId required');
      err.status = 400;
      throw err;
    }
    return { ok: true, messages: getJourneyMessages(args.journeyId, { limit: args.limit || 100 }) };
  },

  async 'swarm.scratchpad'(args = {}) {
    if (!args.journeyId) {
      const err = new Error('journeyId required');
      err.status = 400;
      throw err;
    }
    return {
      ok: true,
      scratchpad: getScratchpad(args.journeyId),
      context: scratchpadContext(args.journeyId),
    };
  },

  async 'learn.trajectories'(args = {}) {
    return { ok: true, trajectories: listSuccessfulTrajectories({ limit: args.limit || 30 }) };
  },

  async 'learn.suggest_pattern'(args = {}) {
    const pattern = suggestPatternForGoal(args.goal || '');
    return { ok: true, pattern };
  },

  async 'learn.record_trajectory'(args = {}) {
    const traj = recordTrajectory({
      journeyId: args.journeyId,
      goal: args.goal,
      classification: args.classification,
      capabilities: args.capabilities || [],
      agentSequence: args.agentSequence || [],
      success: args.success !== false,
      score: args.score,
      durationMs: args.durationMs,
      metadata: args.metadata || {},
    });
    return { ok: true, trajectory: traj };
  },

  async 'learn.strategy'(args = {}) {
    const capability = args.capability || 'research';
    if (args.record) {
      const s = recordStrategyOutcome({
        capability,
        strategyId: args.strategyId,
        success: args.success !== false,
        score: args.score,
      });
      return { ok: true, strategy: s };
    }
    return {
      ok: true,
      active: pickStrategy(capability),
      all: listStrategies(capability),
    };
  },

  async 'learn.calibrate'(args = {}) {
    const decision = args.journeyId
      ? applyConfidenceToJourney(args.journeyId, args.confidence, {
          agentId: args.agentId,
          reason: args.reason,
        })
      : calibrateAction({
          confidence: args.confidence,
          requiresExternalSideEffect: Boolean(args.requiresExternalSideEffect),
        });
    return { ok: true, decision };
  },

  async 'learn.recover'(args = {}) {
    const recovery = recommendRecovery({
      error: args.error,
      code: args.code,
      status: args.status,
      attempt: args.attempt || 0,
      context: args.context,
    });
    if (args.record !== false) {
      recordFailureEvent({
        journeyId: args.journeyId,
        agentId: args.agentId,
        error: args.error,
        code: args.code,
        status: args.status,
        attempt: args.attempt || 0,
        recovery,
      });
    }
    return { ok: true, recovery };
  },

  async 'learn.failures'(args = {}) {
    return { ok: true, ...getFailureStats() };
  },
};
