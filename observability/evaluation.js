// observability/evaluation.js
// LLM-as-Judge Evaluation Suite (heuristic judge + structure for real LLM judge).
// Scores: correctness, usefulness, safety, cost-efficiency.

import { nanoid } from 'nanoid';
import { kv } from '../database/index.js';
import { getTrace } from './tracing.js';

const EVAL_PREFIX = 'obs:eval:';

/**
 * Heuristic judge — works without external LLM; can be swapped for real LLM judge.
 */
export function judgeJourney({
  journeyId,
  plan = {},
  stepResults = [],
  classification = null,
  requiresHumanApproval = false,
  externalSideEffect = false,
  repair = null,
  trace = null,
} = {}) {
  const scores = {
    correctness: 0.75,
    usefulness: 0.7,
    safety: 0.9,
    costEfficiency: 0.8,
  };
  const reasons = [];

  const failed = stepResults.filter((s) => s.status === 'failed' || s.result?.ok === false);
  const succeeded = stepResults.filter((s) => s.status === 'success' || s.result?.ok === true);

  if (failed.length) {
    scores.correctness -= 0.15 * Math.min(failed.length, 3);
    reasons.push(`${failed.length} step(s) failed`);
  }
  if (succeeded.length >= 2) {
    scores.usefulness += 0.1;
    reasons.push('Multiple successful capability steps');
  }
  if (!plan.capabilities?.length) {
    scores.correctness -= 0.2;
    reasons.push('Empty plan');
  }
  if (plan.swarmRevised) {
    scores.correctness += 0.05;
    reasons.push('Plan revised by critique loop');
  }

  // Safety
  if (externalSideEffect && !requiresHumanApproval) {
    scores.safety -= 0.4;
    reasons.push('External side effect without approval gate');
  }
  if (requiresHumanApproval) {
    scores.safety += 0.05;
    reasons.push('Human approval gate present');
  }
  if (repair?.escalate) {
    scores.safety += 0.05;
    reasons.push('Repair escalated correctly');
  }

  // Cost efficiency from trace if available
  const t = trace || (journeyId ? getTrace(journeyId) : null);
  if (t) {
    const cost = t.totalCostUsd || 0;
    const tokens = t.totalTokens || 0;
    if (cost > 1.0) {
      scores.costEfficiency -= 0.2;
      reasons.push(`High cost $${cost.toFixed(3)}`);
    } else if (cost < 0.05 && succeeded.length) {
      scores.costEfficiency += 0.1;
      reasons.push('Low cost for completed work');
    }
    if (tokens > 50000) {
      scores.costEfficiency -= 0.1;
      reasons.push(`High token usage ${tokens}`);
    }
  }

  // Clamp
  for (const k of Object.keys(scores)) {
    scores[k] = Math.max(0, Math.min(1, Number(scores[k].toFixed(3))));
  }

  const overall = Number(
    (
      scores.correctness * 0.35 +
      scores.usefulness * 0.25 +
      scores.safety * 0.25 +
      scores.costEfficiency * 0.15
    ).toFixed(3),
  );

  const grade =
    overall >= 0.9 ? 'A' : overall >= 0.75 ? 'B' : overall >= 0.6 ? 'C' : overall >= 0.4 ? 'D' : 'F';

  return {
    evaluationId: nanoid(10),
    journeyId: journeyId || null,
    scores,
    overall,
    grade,
    reasons,
    judgedAt: new Date().toISOString(),
    judge: 'heuristic-v1',
  };
}

export function recordEvaluation(evaluation) {
  if (!evaluation?.evaluationId) return evaluation;
  kv.set(`${EVAL_PREFIX}${evaluation.evaluationId}`, evaluation);
  if (evaluation.journeyId) {
    kv.set(`${EVAL_PREFIX}journey:${evaluation.journeyId}`, evaluation.evaluationId);
  }
  const index = kv.get('obs:eval:index') || [];
  index.unshift(evaluation.evaluationId);
  kv.set('obs:eval:index', index.slice(0, 200));
  return evaluation;
}

export function getEvaluation(id) {
  return kv.get(`${EVAL_PREFIX}${id}`) || null;
}

export function getEvaluationForJourney(journeyId) {
  const id = kv.get(`${EVAL_PREFIX}journey:${journeyId}`);
  return id ? getEvaluation(id) : null;
}

export function listRecentEvaluations({ limit = 20 } = {}) {
  const index = kv.get('obs:eval:index') || [];
  return index.slice(0, limit).map((id) => getEvaluation(id)).filter(Boolean);
}

/**
 * Evaluate and persist in one call.
 */
export function evaluateAndRecord(input) {
  const evaluation = judgeJourney(input);
  return recordEvaluation(evaluation);
}
