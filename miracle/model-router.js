// miracle/model-router.js
// Multi-Model Router — pick cheap vs strong vs vision models by task.

import { selectModelForTask, AI_GATEWAY_SPEC } from '../cloudflare/runtime.js';
import { recordCost, estimateCostFromTokens } from '../observability/cost.js';

export const TASK_MODEL_MAP = Object.freeze({
  monitoring: { provider: 'workers-ai', model: 'cheap-monitor', tier: 'cheap' },
  research: { provider: 'openai', model: 'gpt-4o-mini', tier: 'balanced' },
  planning: { provider: 'openai', model: 'gpt-4o', tier: 'strong' },
  critique: { provider: 'anthropic', model: 'claude-sonnet', tier: 'strong' },
  creative: { provider: 'openai', model: 'gpt-4o', tier: 'strong' },
  proposal: { provider: 'openai', model: 'gpt-4o', tier: 'strong' },
  qa: { provider: 'openai', model: 'gpt-4o-mini', tier: 'balanced' },
  vision: { provider: 'openai', model: 'gpt-4o-vision', tier: 'vision' },
  browser_heal: { provider: 'openai', model: 'gpt-4o-vision', tier: 'vision' },
  default: { provider: 'workers-ai', model: 'default', tier: 'cheap' },
});

export function routeModel(taskType = 'default', { preferCheap = false } = {}) {
  if (preferCheap) return TASK_MODEL_MAP.monitoring;
  return TASK_MODEL_MAP[taskType] || TASK_MODEL_MAP.default;
}

export function routeAndEstimateCost(taskType, { tokensInput = 0, tokensOutput = 0 } = {}) {
  const route = routeModel(taskType);
  const costUsd = estimateCostFromTokens({
    model: route.model.includes('mini') ? 'gpt-4o-mini' : route.model.includes('claude') ? 'claude-sonnet' : route.tier === 'cheap' ? 'workers-ai' : 'gpt-4o',
    tokensInput,
    tokensOutput,
  });
  return { ...route, estimatedCostUsd: costUsd, gateway: AI_GATEWAY_SPEC };
}

export function logModelUsage({
  taskType,
  agentId = null,
  clientId = null,
  journeyId = null,
  tokensInput = 0,
  tokensOutput = 0,
} = {}) {
  const routed = routeAndEstimateCost(taskType, { tokensInput, tokensOutput });
  const event = recordCost({
    agentId,
    clientId,
    journeyId,
    toolName: `model:${routed.model}`,
    model: routed.model,
    tokensInput,
    tokensOutput,
    costUsd: routed.estimatedCostUsd,
    metadata: { taskType, tier: routed.tier, provider: routed.provider },
  });
  return { routed, event };
}
