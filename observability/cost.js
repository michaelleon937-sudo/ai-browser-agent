// observability/cost.js
// Cost Attribution per Agent / per Client / per Journey.

import { nanoid } from 'nanoid';
import { kv } from '../database/index.js';

const COST_EVENT_PREFIX = 'obs:cost:event:';
const AGENT_COST_PREFIX = 'obs:cost:agent:';
const CLIENT_COST_PREFIX = 'obs:cost:client:';
const DAILY_PREFIX = 'obs:cost:daily:';

/**
 * Record a cost event.
 */
export function recordCost({
  agentId = null,
  clientId = null,
  journeyId = null,
  toolName = null,
  model = null,
  tokensInput = 0,
  tokensOutput = 0,
  costUsd = 0,
  currency = 'USD',
  metadata = {},
} = {}) {
  const id = nanoid(12);
  const event = {
    id,
    agentId,
    clientId,
    journeyId,
    toolName,
    model,
    tokensInput: Number(tokensInput) || 0,
    tokensOutput: Number(tokensOutput) || 0,
    costUsd: Number(costUsd) || 0,
    currency,
    metadata,
    at: new Date().toISOString(),
  };

  kv.set(`${COST_EVENT_PREFIX}${id}`, event);

  // Ring of recent events
  const recent = kv.get('obs:cost:recent') || [];
  recent.unshift(id);
  kv.set('obs:cost:recent', recent.slice(0, 500));

  // Aggregate per agent
  if (agentId) {
    const key = `${AGENT_COST_PREFIX}${agentId}`;
    const agg = kv.get(key) || { agentId, totalUsd: 0, totalTokens: 0, events: 0 };
    agg.totalUsd += event.costUsd;
    agg.totalTokens += event.tokensInput + event.tokensOutput;
    agg.events += 1;
    agg.updatedAt = event.at;
    kv.set(key, agg);
  }

  // Aggregate per client
  if (clientId) {
    const key = `${CLIENT_COST_PREFIX}${clientId}`;
    const agg = kv.get(key) || { clientId, totalUsd: 0, totalTokens: 0, events: 0 };
    agg.totalUsd += event.costUsd;
    agg.totalTokens += event.tokensInput + event.tokensOutput;
    agg.events += 1;
    agg.updatedAt = event.at;
    kv.set(key, agg);
  }

  // Daily total
  const day = event.at.slice(0, 10);
  const dayKey = `${DAILY_PREFIX}${day}`;
  const dayAgg = kv.get(dayKey) || { day, totalUsd: 0, totalTokens: 0, events: 0 };
  dayAgg.totalUsd += event.costUsd;
  dayAgg.totalTokens += event.tokensInput + event.tokensOutput;
  dayAgg.events += 1;
  kv.set(dayKey, dayAgg);

  return event;
}

export function getAgentCost(agentId) {
  return kv.get(`${AGENT_COST_PREFIX}${agentId}`) || { agentId, totalUsd: 0, totalTokens: 0, events: 0 };
}

export function getClientCost(clientId) {
  return kv.get(`${CLIENT_COST_PREFIX}${clientId}`) || { clientId, totalUsd: 0, totalTokens: 0, events: 0 };
}

export function getDailyCost(day = new Date().toISOString().slice(0, 10)) {
  return kv.get(`${DAILY_PREFIX}${day}`) || { day, totalUsd: 0, totalTokens: 0, events: 0 };
}

export function getRecentCostEvents({ limit = 50 } = {}) {
  const ids = kv.get('obs:cost:recent') || [];
  return ids.slice(0, limit).map((id) => kv.get(`${COST_EVENT_PREFIX}${id}`)).filter(Boolean);
}

/**
 * Simple model cost estimator (override with real prices via env later).
 */
export function estimateCostFromTokens({ model = 'default', tokensInput = 0, tokensOutput = 0 } = {}) {
  // Rough defaults ($ per 1M tokens)
  const rates = {
    'gpt-4o': { in: 2.5, out: 10 },
    'gpt-4o-mini': { in: 0.15, out: 0.6 },
    'claude-sonnet': { in: 3, out: 15 },
    'workers-ai': { in: 0.1, out: 0.2 },
    default: { in: 0.5, out: 1.5 },
  };
  const r = rates[model] || rates.default;
  const costUsd = (tokensInput / 1e6) * r.in + (tokensOutput / 1e6) * r.out;
  return Number(costUsd.toFixed(6));
}
