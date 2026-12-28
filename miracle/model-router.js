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

const PROVIDER_ENV_KEYS = Object.freeze({
  'workers-ai': ['CLOUDFLARE_API_TOKEN', 'CF_API_TOKEN'],
  openai: ['OPENAI_API_KEY'],
  anthropic: ['ANTHROPIC_API_KEY'],
});

/**
 * A provider is available only when credentials or an explicit probe say so.
 * Appearing in TASK_MODEL_MAP is not availability.
 */
export function providerAvailability(env = process.env, probe = null) {
  const availability = {};
  for (const [provider, keys] of Object.entries(PROVIDER_ENV_KEYS)) {
    const credentialed = keys.some((key) => Boolean(env?.[key]));
    const probed = typeof probe === 'function' ? Boolean(probe(provider, env)) : credentialed;
    availability[provider] = probed;
  }
  return availability;
}

export function fallbackChain(taskType = 'default', { preferCheap = false, env = process.env, availability = null, probe = null } = {}) {
  const preferred = routeModel(taskType, { preferCheap });
  const known = providerAvailability(env, probe);
  const resolved = availability ? { ...known, ...availability } : known;
  const order = [preferred.provider, 'workers-ai', 'openai', 'anthropic'].filter((provider, index, all) => all.indexOf(provider) === index);
  const viable = order.filter((provider) => resolved[provider] === true);
  return {
    preferred,
    availability: resolved,
    viable,
    selected: viable[0] || null,
  };
}

/**
 * Invoke a model only through the supplied invoker, with timeout, budget and fallback.
 * Never fabricates a completion when every provider is unavailable or rejects the call.
 */
export async function invokeRoutedModel({
  taskType = 'default',
  prompt,
  env = process.env,
  availability = null,
  probe = null,
  invoke = null,
  timeoutMs = 8000,
  maxCostUsd = 0.02,
  tokensInput = 0,
  tokensOutput = 256,
} = {}) {
  const text = String(prompt || '').trim();
  if (!text) {
    return { ok: false, status: 'invalid_input', error: 'prompt is required', attempted: [] };
  }
  const boundedTimeout = Math.max(100, Math.min(Number(timeoutMs) || 8000, 20000));
  const boundedBudget = Math.max(0, Math.min(Number(maxCostUsd) || 0, 1));
  const plan = fallbackChain(taskType, { env, availability, probe });
  const estimate = routeAndEstimateCost(taskType, {
    tokensInput: tokensInput || Math.ceil(text.length / 4),
    tokensOutput,
  });
  if (estimate.estimatedCostUsd > boundedBudget) {
    return {
      ok: false,
      status: 'budget_exceeded',
      estimatedCostUsd: estimate.estimatedCostUsd,
      maxCostUsd: boundedBudget,
      selected: null,
      attempted: [],
    };
  }
  if (!plan.selected) {
    return {
      ok: false,
      status: 'unavailable',
      error: 'No routed provider is authenticated. A routing-table entry is not proof a model can be called.',
      availability: plan.availability,
      attempted: [],
    };
  }
  if (typeof invoke !== 'function') {
    return {
      ok: false,
      status: 'no_invoker',
      error: 'Refusing to call a provider without an explicit invoker.',
      selected: plan.selected,
      attempted: [],
    };
  }

  const attempted = [];
  for (const provider of plan.viable) {
    const model = provider === plan.preferred.provider ? plan.preferred.model : `${provider}-fallback`;
    const started = Date.now();
    let timer;
    try {
      const result = await Promise.race([
        Promise.resolve(invoke({ provider, model, prompt: text, taskType, timeoutMs: boundedTimeout })),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { name: 'TimeoutError' })), boundedTimeout);
        }),
      ]);
      if (!result || result.ok === false) {
        attempted.push({ provider, model, ok: false, error: result?.error || 'provider_rejected', ms: Date.now() - started });
        continue;
      }
      const output = String(result.text || result.output || '').trim();
      if (!output) {
        attempted.push({ provider, model, ok: false, error: 'empty_output', ms: Date.now() - started });
        continue;
      }
      attempted.push({ provider, model, ok: true, ms: Date.now() - started });
      return {
        ok: true,
        status: 'completed',
        provider,
        model: result.model || model,
        text: output,
        attempted,
        estimatedCostUsd: estimate.estimatedCostUsd,
        fellBack: provider !== plan.preferred.provider,
      };
    } catch (err) {
      attempted.push({
        provider,
        model,
        ok: false,
        error: err?.name === 'TimeoutError' ? 'timeout' : (err?.message || 'error'),
        ms: Date.now() - started,
      });
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  return { ok: false, status: 'failed', attempted, selected: plan.selected };
}

