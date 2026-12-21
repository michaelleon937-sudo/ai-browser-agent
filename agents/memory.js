// agents/memory.js
// Long-term memory for the multi-agent fleet ("second brain").
// Uses existing kv_store + client_memory tables. Agents read/write shared context.

import { kv } from '../database/index.js';
import { nanoid } from 'nanoid';

const GLOBAL_PREFIX = 'fleet:memory:';
const AGENT_PREFIX = 'fleet:agent-memory:';

/**
 * Global fleet memory (shared across all agents).
 */
export const globalMemory = {
  get(key) {
    return kv.get(`${GLOBAL_PREFIX}${key}`);
  },
  set(key, value, meta = {}) {
    const existing = this.get(key) || {};
    kv.set(`${GLOBAL_PREFIX}${key}`, {
      value,
      updatedAt: new Date().toISOString(),
      ...meta,
      previous: existing.value !== undefined ? { value: existing.value, at: existing.updatedAt } : undefined,
    });
  },
  delete(key) {
    kv.delete(`${GLOBAL_PREFIX}${key}`);
  },
  listKeys() {
    // kv has no list; callers should use known keys or agent-specific namespaces
    return [];
  },
};

/**
 * Per-agent private memory.
 */
export function agentMemory(agentId) {
  const prefix = `${AGENT_PREFIX}${agentId}:`;
  return {
    get(key) {
      return kv.get(`${prefix}${key}`);
    },
    set(key, value, meta = {}) {
      kv.set(`${prefix}${key}`, {
        value,
        updatedAt: new Date().toISOString(),
        agentId,
        ...meta,
      });
    },
    delete(key) {
      kv.delete(`${prefix}${key}`);
    },
  };
}

/**
 * Record a signal from a continuous/monitor agent so other agents can react.
 */
export function recordSignal({ agentId, type, summary, data = {}, severity = 'info' }) {
  const id = nanoid(10);
  const signal = {
    id,
    agentId,
    type, // e.g. news, client, competitor, opportunity, health
    summary,
    data,
    severity,
    at: new Date().toISOString(),
  };

  // Append to recent signals ring buffer (last 200)
  const recent = globalMemory.get('recent-signals') || { items: [] };
  recent.items = [signal, ...(recent.items || [])].slice(0, 200);
  globalMemory.set('recent-signals', recent.items);

  // Also store last signal per type
  globalMemory.set(`last-signal:${type}`, signal);

  return signal;
}

export function getRecentSignals({ type, limit = 20 } = {}) {
  const recent = globalMemory.get('recent-signals') || { items: [] };
  let items = recent.items || recent || [];
  if (!Array.isArray(items)) items = [];
  if (type) items = items.filter((s) => s.type === type);
  return items.slice(0, limit);
}

/**
 * Client / prospect context for the second-brain effect.
 */
export function rememberClientFact({ companyId, contactId, prospectId, key, value, source = 'fleet', confidence = 'INFERRED' }) {
  // Prefer structured client_memory table when ids present; fall back to kv
  try {
    const { getDb } = require('../database/index.js');
    const id = nanoid(12);
    const now = new Date().toISOString();
    getDb().prepare(`
      INSERT INTO client_memory (id, company_id, contact_id, prospect_id, key, value, confidence, source, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, companyId || null, contactId || null, prospectId || null, key, String(value), confidence, source, now, now);
    return { id, key, value };
  } catch {
    globalMemory.set(`client-fact:${companyId || prospectId || 'unknown'}:${key}`, { value, source, confidence });
    return { key, value };
  }
}

export function getClientFacts({ companyId, prospectId, limit = 50 } = {}) {
  try {
    const { getDb } = require('../database/index.js');
    if (companyId) {
      return getDb().prepare('SELECT * FROM client_memory WHERE company_id = ? ORDER BY updated_at DESC LIMIT ?').all(companyId, limit);
    }
    if (prospectId) {
      return getDb().prepare('SELECT * FROM client_memory WHERE prospect_id = ? ORDER BY updated_at DESC LIMIT ?').all(prospectId, limit);
    }
  } catch {}
  return [];
}

/**
 * Snapshot of "second brain" state for orchestrator / health agent.
 */
export function getSecondBrainSnapshot() {
  return {
    recentSignals: getRecentSignals({ limit: 15 }),
    lastNews: globalMemory.get('last-signal:news') || null,
    lastClient: globalMemory.get('last-signal:client') || null,
    lastOpportunity: globalMemory.get('last-signal:opportunity') || null,
    lastHealth: globalMemory.get('last-signal:health') || null,
    updatedAt: new Date().toISOString(),
  };
}
