// agents/handoff-graph.js
// Specialist Handoff Graph — non-linear routing between agents.
// Branches based on confidence, capability needs, and journey type.

import { findAgentsForCapability, getAgent } from './registry.js';
import { handoff, sendMessage, MESSAGE_TYPES } from './messaging.js';
import { writeFact, recordDecision, setConfidence, getScratchpad } from './scratchpad.js';

/** Default capability graph (edges = natural handoffs) */
export const DEFAULT_HANDOFF_GRAPH = Object.freeze({
  research: ['financial', 'creative', 'sales', 'website'],
  financial: ['sales', 'creative'],
  creative: ['website', 'qa', 'sales'],
  website: ['qa', 'repair', 'delivery'],
  qa: ['repair', 'delivery', 'creative'],
  repair: ['qa', 'delivery'],
  sales: ['relationship', 'crm', 'delivery'],
  crm: ['relationship', 'sales'],
  relationship: ['crm', 'delivery'],
  delivery: [],
});

/** Preferred agent id per capability (best specialist) */
export const CAPABILITY_PRIMARY = Object.freeze({
  research: 'research-core',
  browser: 'browser-core',
  creative: 'creative-core',
  financial: 'financial-core',
  sales: 'sales-proposal',
  website: 'website-core',
  qa: 'qa-content',
  repair: 'repair-auto',
  crm: 'outreach-core',
  relationship: 'out-followup',
  delivery: 'orchestrator-main',
});

/**
 * Resolve next agents given current capability + confidence.
 * Low confidence → insert critic / research reinforcement.
 * High confidence → skip optional stages when safe.
 */
export function resolveNextHandoffs({
  currentCapability,
  confidence = 0.7,
  goal = '',
  alreadyRan = [],
  graph = DEFAULT_HANDOFF_GRAPH,
} = {}) {
  const edges = graph[currentCapability] || [];
  const next = [];

  // Low confidence: force research or critic before advancing
  if (confidence < 0.45 && currentCapability !== 'research') {
    if (!alreadyRan.includes('research-core')) {
      next.push({ agentId: 'research-core', capability: 'research', reason: 'low_confidence_reinforce' });
    }
    next.push({ agentId: 'sys-eval', capability: 'qa', reason: 'low_confidence_critique' });
  }

  for (const cap of edges) {
    const primaryId = CAPABILITY_PRIMARY[cap];
    if (primaryId && !alreadyRan.includes(primaryId)) {
      // High confidence can skip pure QA if already strong
      if (cap === 'qa' && confidence > 0.9 && alreadyRan.some((id) => id.includes('qa'))) continue;
      next.push({
        agentId: primaryId,
        capability: cap,
        reason: 'graph_edge',
      });
    } else {
      const candidates = findAgentsForCapability(cap);
      const pick = candidates.find((a) => !alreadyRan.includes(a.id));
      if (pick) next.push({ agentId: pick.id, capability: cap, reason: 'capability_match' });
    }
  }

  return next;
}

/**
 * Build a full recommended path for a journey (graph walk + confidence gates).
 */
export function buildHandoffPath({
  startCapability = 'research',
  goal = '',
  initialConfidence = 0.6,
  maxDepth = 8,
} = {}) {
  const path = [];
  const already = new Set();
  let current = startCapability;
  let confidence = initialConfidence;
  let depth = 0;

  const startAgent = CAPABILITY_PRIMARY[startCapability] || findAgentsForCapability(startCapability)[0]?.id;
  if (startAgent) {
    path.push({ agentId: startAgent, capability: startCapability, reason: 'start' });
    already.add(startAgent);
  }

  while (depth < maxDepth) {
    const nexts = resolveNextHandoffs({
      currentCapability: current,
      confidence,
      goal,
      alreadyRan: [...already],
    });
    if (!nexts.length) break;
    const step = nexts[0];
    if (already.has(step.agentId)) break;
    path.push(step);
    already.add(step.agentId);
    current = step.capability;
    // Simulate confidence drift (real system updates from agent results)
    if (step.reason === 'low_confidence_reinforce') confidence = Math.min(1, confidence + 0.15);
    depth += 1;
  }

  return {
    path,
    agentIds: path.map((p) => p.agentId),
    capabilities: path.map((p) => p.capability),
  };
}

/**
 * Execute a handoff: message + scratchpad decision.
 */
export function performHandoff({
  fromAgentId,
  toAgentId,
  journeyId,
  reason,
  confidence = null,
  context = {},
} = {}) {
  const msg = handoff({
    from: fromAgentId,
    to: toAgentId,
    journeyId,
    reason,
    context,
    confidence,
  });
  if (journeyId) {
    recordDecision(journeyId, `handoff:${fromAgentId}→${toAgentId}`, {
      agentId: fromAgentId,
      confidence,
      reason,
    });
    if (confidence != null) setConfidence(journeyId, confidence, { agentId: fromAgentId, reason });
  }
  return msg;
}

export function suggestPathForGoal(goal = '') {
  const g = String(goal).toLowerCase();
  let start = 'research';
  if (g.includes('website') || g.includes('landing') || g.includes('site')) start = 'website';
  else if (g.includes('logo') || g.includes('brand') || g.includes('design') || g.includes('presentation')) start = 'creative';
  else if (g.includes('price') || g.includes('quote') || g.includes('proposal') || g.includes('roi')) start = 'sales';
  else if (g.includes('client') || g.includes('crm') || g.includes('follow')) start = 'crm';
  return buildHandoffPath({ startCapability: start, goal });
}
