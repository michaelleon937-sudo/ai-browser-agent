// agents/critique.js
// Debate / Critique Loop: Proposer → Critic → Judge.
// Engineers see deliberation instead of single-shot generation.

import { nanoid } from 'nanoid';
import { sendMessage, MESSAGE_TYPES } from './messaging.js';
import { recordDecision, writeArtifact, setConfidence, addNote, scratchpadContext } from './scratchpad.js';
import { kv } from '../database/index.js';

const DEBATE_PREFIX = 'swarm:debate:';

/**
 * Structured critique of a plan or artifact.
 * Heuristic critic (no LLM required for the protocol itself).
 */
export function critiquePlan(plan = {}, context = {}) {
  const issues = [];
  const suggestions = [];
  let score = 0.75;

  const goal = plan.goal || context.goal || '';
  const steps = plan.steps || plan.capabilities || plan.path || [];
  const stepCount = Array.isArray(steps) ? steps.length : 0;

  if (!goal || String(goal).trim().length < 8) {
    issues.push({ code: 'weak_goal', severity: 'high', message: 'Goal is missing or too vague' });
    score -= 0.2;
    suggestions.push('Clarify the concrete deliverable and success criteria');
  }

  if (stepCount === 0) {
    issues.push({ code: 'empty_plan', severity: 'high', message: 'Plan has no steps' });
    score -= 0.25;
  } else if (stepCount === 1) {
    issues.push({ code: 'shallow_plan', severity: 'medium', message: 'Single-step plan may miss QA/delivery' });
    score -= 0.1;
    suggestions.push('Add QA and delivery/approval gates');
  }

  const caps = plan.capabilities || steps.map((s) => s.capability || s).filter(Boolean);
  if (caps.includes('website') || caps.includes('creative')) {
    if (!caps.includes('qa')) {
      issues.push({ code: 'missing_qa', severity: 'high', message: 'Creative/website work without QA step' });
      score -= 0.15;
      suggestions.push('Insert QA capability before delivery');
    }
  }

  if (caps.includes('sales') || caps.includes('relationship')) {
    if (!plan.requiresHumanApproval && plan.approved !== true) {
      suggestions.push('Ensure external outreach remains approval-gated');
    }
  }

  if (plan.confidence != null && plan.confidence < 0.5) {
    issues.push({ code: 'low_confidence', severity: 'medium', message: 'Upstream confidence is low' });
    score -= 0.1;
    suggestions.push('Run additional research before committing');
  }

  score = Math.max(0, Math.min(1, score));

  return {
    ok: issues.filter((i) => i.severity === 'high').length === 0,
    score,
    issues,
    suggestions,
    summary: issues.length
      ? `Critique found ${issues.length} issue(s), score ${(score * 100).toFixed(0)}%`
      : `Critique passed with score ${(score * 100).toFixed(0)}%`,
  };
}

/**
 * Judge picks between original plan and revised plan (or accepts with conditions).
 */
export function judgeDebate({ proposal, critique, revised = null } = {}) {
  const critiqueScore = critique?.score ?? 0.5;
  const hasHighIssues = (critique?.issues || []).some((i) => i.severity === 'high');

  if (!hasHighIssues && critiqueScore >= 0.7) {
    return {
      decision: 'accept',
      chosen: 'proposal',
      confidence: critiqueScore,
      reason: 'Critique passed; original proposal accepted',
      conditions: critique?.suggestions || [],
    };
  }

  if (revised && critiqueScore < 0.7) {
    return {
      decision: 'accept_revised',
      chosen: 'revised',
      confidence: Math.min(0.85, critiqueScore + 0.15),
      reason: 'High issues or low score — revised plan preferred',
      conditions: critique?.suggestions || [],
    };
  }

  return {
    decision: 'revise',
    chosen: null,
    confidence: critiqueScore,
    reason: hasHighIssues ? 'Blocking issues require revision' : 'Score below threshold',
    conditions: critique?.suggestions || [],
    issues: critique?.issues || [],
  };
}

/**
 * Full debate cycle for a journey plan.
 * Proposer (plan) → Critic → optional revise → Judge.
 */
export function runDebateCycle({
  journeyId,
  proposerAgentId = 'orchestrator-main',
  criticAgentId = 'sys-eval',
  judgeAgentId = 'orchestrator-main',
  plan,
  context = {},
} = {}) {
  const debateId = nanoid(10);
  const critique = critiquePlan(plan, context);

  // Messaging trail
  sendMessage({
    from: proposerAgentId,
    to: criticAgentId,
    type: MESSAGE_TYPES.REQUEST,
    journeyId,
    subject: 'Please critique this plan',
    data: { debateId, plan },
    confidence: plan?.confidence ?? null,
  });

  sendMessage({
    from: criticAgentId,
    to: judgeAgentId,
    type: MESSAGE_TYPES.CRITIQUE,
    journeyId,
    subject: critique.summary,
    data: { debateId, critique },
    confidence: critique.score,
  });

  // Simple auto-revise: inject missing QA if needed
  let revised = null;
  if (!critique.ok) {
    revised = { ...plan };
    const caps = new Set(revised.capabilities || []);
    for (const issue of critique.issues) {
      if (issue.code === 'missing_qa') caps.add('qa');
      if (issue.code === 'shallow_plan') {
        caps.add('qa');
        caps.add('delivery');
      }
    }
    revised.capabilities = [...caps];
    revised.steps = (revised.steps || []).concat(
      [...caps]
        .filter((c) => !(revised.steps || []).some((s) => (s.capability || s) === c))
        .map((c) => ({ capability: c, status: 'pending', injectedBy: 'critic' })),
    );
    revised.revisedFromDebate = debateId;
  }

  const judgement = judgeDebate({ proposal: plan, critique, revised });

  sendMessage({
    from: judgeAgentId,
    to: null,
    type: MESSAGE_TYPES.JUDGEMENT,
    journeyId,
    subject: `Judge: ${judgement.decision}`,
    data: { debateId, judgement },
    confidence: judgement.confidence,
  });

  if (journeyId) {
    writeArtifact(journeyId, `debate:${debateId}`, { critique, judgement, revised }, { agentId: criticAgentId });
    recordDecision(journeyId, `debate:${judgement.decision}`, {
      agentId: judgeAgentId,
      confidence: judgement.confidence,
      reason: judgement.reason,
    });
    setConfidence(journeyId, judgement.confidence, { agentId: judgeAgentId, reason: judgement.reason });
    addNote(journeyId, critique.summary, { agentId: criticAgentId });
  }

  const record = {
    debateId,
    journeyId,
    proposal: plan,
    critique,
    revised,
    judgement,
    finalPlan: judgement.chosen === 'revised' && revised ? revised : plan,
    at: new Date().toISOString(),
  };

  kv.set(`${DEBATE_PREFIX}${debateId}`, record);
  if (journeyId) {
    const list = kv.get(`${DEBATE_PREFIX}journey:${journeyId}`) || [];
    list.push(debateId);
    kv.set(`${DEBATE_PREFIX}journey:${journeyId}`, list.slice(-20));
  }

  return record;
}

export function getDebate(debateId) {
  return kv.get(`${DEBATE_PREFIX}${debateId}`) || null;
}
