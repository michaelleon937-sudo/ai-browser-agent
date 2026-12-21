// control/tools/observability.js

import { getTrace, listRecentTraces, startTrace, endTrace, indexTrace } from '../../observability/tracing.js';
import { evaluateAndRecord, getEvaluation, listRecentEvaluations, getEvaluationForJourney } from '../../observability/evaluation.js';
import { recordCost, getAgentCost, getClientCost, getDailyCost, getRecentCostEvents, estimateCostFromTokens } from '../../observability/cost.js';
import { buildReplay, getReplay, getReplayStep } from '../../observability/replay.js';
import { getLiveDashboard } from '../../observability/dashboard.js';

export const observabilityTools = {
  async 'obs.dashboard'(args = {}) {
    return { ok: true, dashboard: getLiveDashboard() };
  },

  async 'obs.trace'(args = {}) {
    if (args.traceId || args.journeyId) {
      return { ok: true, trace: getTrace(args.traceId || args.journeyId) };
    }
    return { ok: true, traces: listRecentTraces({ limit: args.limit || 20 }) };
  },

  async 'obs.evaluate'(args = {}) {
    if (args.journeyId && !args.plan && !args.stepResults) {
      const existing = getEvaluationForJourney(args.journeyId);
      if (existing) return { ok: true, evaluation: existing };
    }
    const evaluation = evaluateAndRecord({
      journeyId: args.journeyId,
      plan: args.plan || {},
      stepResults: args.stepResults || [],
      classification: args.classification,
      requiresHumanApproval: args.requiresHumanApproval,
      externalSideEffect: args.externalSideEffect,
      repair: args.repair,
    });
    return { ok: true, evaluation };
  },

  async 'obs.evaluations'(args = {}) {
    return { ok: true, evaluations: listRecentEvaluations({ limit: args.limit || 20 }) };
  },

  async 'obs.cost'(args = {}) {
    if (args.record) {
      const event = recordCost({
        agentId: args.agentId,
        clientId: args.clientId,
        journeyId: args.journeyId,
        toolName: args.toolName,
        model: args.model,
        tokensInput: args.tokensInput,
        tokensOutput: args.tokensOutput,
        costUsd: args.costUsd ?? estimateCostFromTokens({
          model: args.model,
          tokensInput: args.tokensInput,
          tokensOutput: args.tokensOutput,
        }),
      });
      return { ok: true, event };
    }
    return {
      ok: true,
      daily: getDailyCost(args.day),
      agent: args.agentId ? getAgentCost(args.agentId) : null,
      client: args.clientId ? getClientCost(args.clientId) : null,
      recent: getRecentCostEvents({ limit: args.limit || 30 }),
    };
  },

  async 'obs.replay'(args = {}) {
    if (!args.journeyId) {
      const err = new Error('journeyId required');
      err.status = 400;
      throw err;
    }
    if (args.stepIndex != null) {
      return { ok: true, step: getReplayStep(args.journeyId, Number(args.stepIndex)) };
    }
    const replay = args.rebuild ? buildReplay(args.journeyId) : (getReplay(args.journeyId) || buildReplay(args.journeyId));
    return { ok: true, replay };
  },
};
