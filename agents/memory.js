// agents/memory.js
// Long-term memory for the multi-agent fleet ("second brain").
// Uses existing kv_store + client_memory tables. Agents read/write shared context.

import { kv, getDb } from '../database/index.js';
import { nanoid } from 'nanoid';

const GLOBAL_PREFIX = 'fleet:memory:';
const AGENT_PREFIX = 'fleet:agent-memory:';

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
    return [];
  },
};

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

export function recordSignal({ agentId, type, summary, data = {}, severity = 'info' }) {
  const id = nanoid(10);
  const signal = {
    id,
    agentId,
    type,
    summary,
    data,
    severity,
    at: new Date().toISOString(),
  };

  const recent = globalMemory.get('recent-signals') || { items: [] };
  const items = Array.isArray(recent.items) ? recent.items : Array.isArray(recent) ? recent : [];
  globalMemory.set('recent-signals', [signal, ...items].slice(0, 200));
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

export function rememberClientFact({ companyId, contactId, prospectId, key, value, source = 'fleet', confidence = 'INFERRED' }) {
  try {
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
    if (companyId) {
      return getDb().prepare('SELECT * FROM client_memory WHERE company_id = ? ORDER BY updated_at DESC LIMIT ?').all(companyId, limit);
    }
    if (prospectId) {
      return getDb().prepare('SELECT * FROM client_memory WHERE prospect_id = ? ORDER BY updated_at DESC LIMIT ?').all(prospectId, limit);
    }
  } catch {}
  return [];
}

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
