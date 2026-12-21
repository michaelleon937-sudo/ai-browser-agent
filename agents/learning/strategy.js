// agents/learning/strategy.js
// Automatic Prompt / Strategy Evolution.
// Tracks strategy variants per capability; promotes winners after enough samples.

import { nanoid } from 'nanoid';
import { kv } from '../../database/index.js';

const STRAT_PREFIX = 'learn:strategy:';
const ACTIVE_PREFIX = 'learn:strategy:active:';

/** Built-in strategy variants (prompts / approaches) per capability */
export const DEFAULT_STRATEGIES = {
  research: [
    { id: 'research-broad', name: 'Broad then narrow', description: 'Wide search first, then deep-dive top sources' },
    { id: 'research-targeted', name: 'Targeted queries', description: 'Precise queries from goal keywords only' },
    { id: 'research-competitor-first', name: 'Competitor-first', description: 'Start from competitor landscape then market' },
  ],
  creative: [
    { id: 'creative-brand-first', name: 'Brand-first', description: 'Lock brand kit before variants' },
    { id: 'creative-explore', name: 'Explore variants', description: 'Generate multiple directions then select' },
  ],
  website: [
    { id: 'website-structure-first', name: 'IA first', description: 'Information architecture then visual' },
    { id: 'website-conversion', name: 'Conversion-first', description: 'Optimize for CTA and clarity' },
  ],
  sales: [
    { id: 'sales-value', name: 'Value-led', description: 'Lead with ROI and outcomes' },
    { id: 'sales-problem', name: 'Problem-led', description: 'Lead with pain points then solution' },
  ],
  qa: [
    { id: 'qa-strict', name: 'Strict checklist', description: 'Fail on any high-severity issue' },
    { id: 'qa-balanced', name: 'Balanced', description: 'Allow minor issues with notes' },
  ],
};

function statsKey(capability, strategyId) {
  return `${STRAT_PREFIX}${capability}:${strategyId}`;
}

export function ensureStrategies(capability) {
  const list = DEFAULT_STRATEGIES[capability] || [
    { id: `${capability}-default`, name: 'Default', description: 'Default approach' },
  ];
  for (const s of list) {
    const key = statsKey(capability, s.id);
    if (!kv.get(key)) {
      kv.set(key, {
        ...s,
        capability,
        runs: 0,
        successes: 0,
        failures: 0,
        totalScore: 0,
        avgScore: 0,
        active: true,
      });
    }
  }
  return list;
}

export function recordStrategyOutcome({
  capability,
  strategyId,
  success,
  score = null,
} = {}) {
  if (!capability || !strategyId) return null;
  ensureStrategies(capability);
  const key = statsKey(capability, strategyId);
  const s = kv.get(key) || { id: strategyId, capability, runs: 0, successes: 0, failures: 0, totalScore: 0 };
  s.runs += 1;
  if (success) s.successes += 1;
  else s.failures += 1;
  if (score != null) {
    s.totalScore += Number(score);
    s.avgScore = s.totalScore / s.runs;
  } else {
    s.avgScore = s.runs ? s.successes / s.runs : 0;
  }
  s.updatedAt = new Date().toISOString();
  kv.set(key, s);
  maybePromote(capability);
  return s;
}

/**
 * After enough samples, set the highest avgScore strategy as active.
 */
function maybePromote(capability) {
  const list = ensureStrategies(capability);
  const stats = list.map((s) => kv.get(statsKey(capability, s.id))).filter(Boolean);
  const eligible = stats.filter((s) => s.runs >= 5);
  if (!eligible.length) return;
  eligible.sort((a, b) => (b.avgScore || 0) - (a.avgScore || 0));
  const winner = eligible[0];
  kv.set(`${ACTIVE_PREFIX}${capability}`, {
    strategyId: winner.id,
    avgScore: winner.avgScore,
    runs: winner.runs,
    promotedAt: new Date().toISOString(),
  });
}

export function getActiveStrategy(capability) {
  ensureStrategies(capability);
  const active = kv.get(`${ACTIVE_PREFIX}${capability}`);
  if (active?.strategyId) {
    return kv.get(statsKey(capability, active.strategyId)) || active;
  }
  // Fallback: first default
  const list = DEFAULT_STRATEGIES[capability];
  if (list?.[0]) return kv.get(statsKey(capability, list[0].id)) || list[0];
  return null;
}

export function listStrategies(capability) {
  const list = ensureStrategies(capability);
  return list.map((s) => kv.get(statsKey(capability, s.id)) || s);
}

/**
 * Suggest strategy for a capability (active winner or explore).
 * epsilon-greedy style: 15% explore.
 */
export function pickStrategy(capability, { exploreRate = 0.15 } = {}) {
  const strategies = listStrategies(capability);
  if (!strategies.length) return null;
  if (Math.random() < exploreRate) {
    return strategies[Math.floor(Math.random() * strategies.length)];
  }
  return getActiveStrategy(capability) || strategies[0];
}
