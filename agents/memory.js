// agents/memory.js
// Durable long-term memory for the multi-agent fleet (second brain).

import { kv, getDb } from '../database/index.js';
import { nanoid } from 'nanoid';

const GLOBAL_PREFIX = 'fleet:memory:';
const AGENT_PREFIX = 'fleet:agent-memory:';

export const globalMemory = {
  get(key) {
    const stored = kv.get(`${GLOBAL_PREFIX}${key}`);
    if (stored && typeof stored === 'object' && Object.prototype.hasOwnProperty.call(stored, 'value') && Object.prototype.hasOwnProperty.call(stored, 'updatedAt')) {
      return stored.value;
    }
    return stored;
  },
  set(key, value, meta = {}) {
    const existing = kv.get(`${GLOBAL_PREFIX}${key}`);
    const existingValue = existing && typeof existing === 'object' && Object.prototype.hasOwnProperty.call(existing, 'value') ? existing.value : existing;
    kv.set(`${GLOBAL_PREFIX}${key}`, {
      value,
      updatedAt: new Date().toISOString(),
      ...meta,
      previous: existingValue !== undefined ? { value: existingValue, at: existing?.updatedAt || null } : undefined,
    });
  },
  delete(key) { kv.delete(`${GLOBAL_PREFIX}${key}`); },
  listKeys() { return []; },
};

export function agentMemory(agentId) {
  const prefix = `${AGENT_PREFIX}${agentId}:`;
  return {
    get(key) {
      const stored = kv.get(`${prefix}${key}`);
      return stored && typeof stored === 'object' && Object.prototype.hasOwnProperty.call(stored, 'value') && Object.prototype.hasOwnProperty.call(stored, 'updatedAt') ? stored.value : stored;
    },
    set(key, value, meta = {}) {
      kv.set(`${prefix}${key}`, { value, updatedAt: new Date().toISOString(), agentId, ...meta });
    },
    delete(key) { kv.delete(`${prefix}${key}`); },
  };
}

export function recordSignal({ agentId, type, summary, data = {}, severity = 'info' }) {
  const signal = { id: nanoid(10), agentId, type, summary, data, severity, at: new Date().toISOString() };
  const recent = globalMemory.get('recent-signals');
  const items = Array.isArray(recent) ? recent : [];
  globalMemory.set('recent-signals', [signal, ...items].slice(0, 200));
  globalMemory.set(`last-signal:${type}`, signal);
  return signal;
}

export function getRecentSignals({ type, limit = 20 } = {}) {
  let items = globalMemory.get('recent-signals') || [];
  if (!Array.isArray(items)) items = [];
  if (type) items = items.filter((signal) => signal.type === type);
  return items.slice(0, Math.max(0, Number(limit) || 0));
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
    return { key, value, storedIn: 'kv' };
  }
}

export function getClientFacts({ companyId, prospectId, limit = 50 } = {}) {
  try {
    if (companyId) return getDb().prepare('SELECT * FROM client_memory WHERE company_id = ? ORDER BY updated_at DESC LIMIT ?').all(companyId, limit);
    if (prospectId) return getDb().prepare('SELECT * FROM client_memory WHERE prospect_id = ? ORDER BY updated_at DESC LIMIT ?').all(prospectId, limit);
  } catch { /* older databases fall back to the KV-backed second brain */ }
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
