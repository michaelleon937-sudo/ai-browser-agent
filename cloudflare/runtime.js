// cloudflare/runtime.js
// Cloudflare-Native Superpowers — contracts + local fallbacks.
// Durable Objects, Workflows, Vectorize, Workers AI + AI Gateway, Browser Rendering, Queues.

import { runContinuousAgentTick, CLOUDFLARE_CONTINUOUS_SPEC } from '../agents/cloudflare-continuous.js';
import { kv } from '../database/index.js';

/**
 * Durable Object naming convention (one DO per continuous agent or per client).
 */
export function durableObjectIdForAgent(agentId) {
  return `agent:${agentId}`;
}

export function durableObjectIdForClient(clientId) {
  return `client:${clientId}`;
}

/**
 * Local stand-in for Durable Object state (persisted in kv).
 * In production CF, this maps to DO storage.
 */
export function doGetState(doId) {
  return kv.get(`cf:do:${doId}`) || { id: doId, data: {}, updatedAt: null };
}

export function doPutState(doId, data) {
  const state = { id: doId, data, updatedAt: new Date().toISOString() };
  kv.set(`cf:do:${doId}`, state);
  return state;
}

/**
 * Workflow definition for long-running multi-step journeys.
 * CF Workflows would orchestrate these steps with retries/sleeps.
 */
export const JOURNEY_WORKFLOW_STEPS = Object.freeze([
  { id: 'classify', name: 'Classify inbound' },
  { id: 'plan', name: 'Plan with fleet + swarm' },
  { id: 'debate', name: 'Critique / debate' },
  { id: 'execute', name: 'Execute capability steps' },
  { id: 'qa', name: 'QA' },
  { id: 'repair', name: 'Bounded repair if needed' },
  { id: 'evaluate', name: 'Judge evaluation' },
  { id: 'approve', name: 'Human approval gate' },
  { id: 'deliver', name: 'Prepare delivery' },
  { id: 'learn', name: 'Record trajectory + costs' },
]);

export function createWorkflowInstance({ journeyId, goal, steps = JOURNEY_WORKFLOW_STEPS } = {}) {
  const instance = {
    journeyId,
    goal,
    steps: steps.map((s) => ({ ...s, status: 'pending', startedAt: null, endedAt: null })),
    status: 'running',
    createdAt: new Date().toISOString(),
  };
  kv.set(`cf:workflow:${journeyId}`, instance);
  return instance;
}

export function advanceWorkflowStep(journeyId, stepId, { status = 'ok', result = null } = {}) {
  const instance = kv.get(`cf:workflow:${journeyId}`);
  if (!instance) return null;
  const step = instance.steps.find((s) => s.id === stepId);
  if (step) {
    step.status = status;
    step.endedAt = new Date().toISOString();
    step.result = result;
  }
  const allDone = instance.steps.every((s) => s.status !== 'pending');
  if (allDone) instance.status = 'completed';
  kv.set(`cf:workflow:${journeyId}`, instance);
  return instance;
}

/**
 * Vectorize-style semantic memory (local embedding-free keyword index).
 * Production: use Cloudflare Vectorize with real embeddings.
 */
export function vectorUpsert({ id, namespace = 'default', text, metadata = {} } = {}) {
  const key = `cf:vector:${namespace}:${id}`;
  const tokens = String(text || '')
    .toLowerCase()
    .split(/\W+/)
    .filter((t) => t.length > 2)
    .slice(0, 80);
  const doc = { id, namespace, text: String(text || '').slice(0, 4000), tokens, metadata, at: new Date().toISOString() };
  kv.set(key, doc);
  const index = kv.get(`cf:vector:index:${namespace}`) || [];
  if (!index.includes(id)) {
    index.unshift(id);
    kv.set(`cf:vector:index:${namespace}`, index.slice(0, 500));
  }
  return doc;
}

export function vectorQuery({ namespace = 'default', query = '', limit = 5 } = {}) {
  const qTokens = new Set(
    String(query)
      .toLowerCase()
      .split(/\W+/)
      .filter((t) => t.length > 2),
  );
  const index = kv.get(`cf:vector:index:${namespace}`) || [];
  const scored = [];
  for (const id of index) {
    const doc = kv.get(`cf:vector:${namespace}:${id}`);
    if (!doc) continue;
    let score = 0;
    for (const t of doc.tokens || []) if (qTokens.has(t)) score += 1;
    if (score > 0) scored.push({ id, score, text: doc.text, metadata: doc.metadata });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}

/**
 * Workers AI + AI Gateway routing contract.
 */
export const AI_GATEWAY_SPEC = Object.freeze({
  providers: ['workers-ai', 'openai', 'anthropic'],
  routing: {
    monitoring: 'workers-ai',      // cheap continuous ticks
    planning: 'openai',            // strong planning
    creative: 'openai',
    critique: 'anthropic',
    fallback: 'workers-ai',
  },
  features: ['caching', 'rate-limiting', 'cost-logging', 'fallback', 'observability'],
});

export function selectModelForTask(taskType = 'default') {
  return AI_GATEWAY_SPEC.routing[taskType] || AI_GATEWAY_SPEC.routing.fallback;
}

/**
 * Queue message shapes for continuous ticks + signals.
 */
export function enqueueContinuousTick(agentId, payload = {}) {
  const msg = {
    type: 'continuous-tick',
    agentId,
    payload,
    enqueuedAt: new Date().toISOString(),
  };
  const q = kv.get('cf:queue:fleet-ticks') || [];
  q.push(msg);
  kv.set('cf:queue:fleet-ticks', q.slice(-200));
  return msg;
}

export async function processTickQueue({ max = 10 } = {}) {
  const q = kv.get('cf:queue:fleet-ticks') || [];
  const batch = q.slice(0, max);
  const remaining = q.slice(max);
  kv.set('cf:queue:fleet-ticks', remaining);
  const results = [];
  for (const msg of batch) {
    try {
      const r = await runContinuousAgentTick(msg.agentId, msg.payload);
      results.push({ agentId: msg.agentId, ok: r.ok, result: r });
    } catch (err) {
      results.push({ agentId: msg.agentId, ok: false, error: err.message });
    }
  }
  return results;
}

export function getCloudflareArchitecture() {
  return {
    continuous: CLOUDFLARE_CONTINUOUS_SPEC,
    durableObjects: {
      agentPattern: 'agent:{agentId}',
      clientPattern: 'client:{clientId}',
    },
    workflows: { steps: JOURNEY_WORKFLOW_STEPS },
    vectorize: { namespaces: ['clients', 'research', 'proposals', 'tenders'] },
    aiGateway: AI_GATEWAY_SPEC,
    queues: ['fleet-ticks', 'fleet-signals'],
    browserRendering: true,
    cronHybrid: true,
  };
}
