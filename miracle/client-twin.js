// miracle/client-twin.js
// Client Twin — digital twin per important client.

import { nanoid } from 'nanoid';
import { kv } from '../database/index.js';
import { getClientFacts, rememberClientFact } from '../agents/memory.js';
import { vectorUpsert, vectorQuery } from '../cloudflare/runtime.js';

const TWIN_PREFIX = 'miracle:twin:';

export function getOrCreateTwin({ clientId, companyId, name, country, sector } = {}) {
  const id = clientId || companyId || nanoid(10);
  let twin = kv.get(`${TWIN_PREFIX}${id}`);
  if (!twin) {
    twin = {
      id,
      name: name || id,
      country: country || null,
      sector: sector || null,
      preferences: {},
      history: [],
      openOpportunities: [],
      lastInteractionAt: null,
      nextBestAction: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    kv.set(`${TWIN_PREFIX}${id}`, twin);
    const index = kv.get('miracle:twin:index') || [];
    if (!index.includes(id)) {
      index.unshift(id);
      kv.set('miracle:twin:index', index.slice(0, 500));
    }
  }
  return twin;
}

export function updateTwin(clientId, patch = {}, { skipVector = false } = {}) {
  const twin = getOrCreateTwin({ clientId });
  const next = {
    ...twin,
    ...patch,
    preferences: { ...twin.preferences, ...(patch.preferences || {}) },
    updatedAt: new Date().toISOString(),
  };
  kv.set(`${TWIN_PREFIX}${clientId}`, next);
  if (!skipVector) {
    vectorUpsert({
      id: clientId,
      namespace: 'clients',
      text: `${next.name} ${next.country || ''} ${next.sector || ''} ${JSON.stringify(next.preferences)}`,
      metadata: { country: next.country, sector: next.sector },
    });
  }
  return next;
}

export function recordTwinEvent(clientId, event) {
  const twin = getOrCreateTwin({ clientId });
  const history = [
    { id: nanoid(8), ...event, at: new Date().toISOString() },
    ...(twin.history || []),
  ].slice(0, 100);
  return updateTwin(clientId, {
    history,
    lastInteractionAt: new Date().toISOString(),
  });
}

export function setNextBestAction(clientId, action) {
  return updateTwin(clientId, {
    nextBestAction: {
      ...action,
      at: new Date().toISOString(),
    },
  });
}

/**
 * Heuristic next-best-action from twin state.
 */
export function computeNextBestAction(clientId) {
  const twin = getOrCreateTwin({ clientId });
  const daysSince = twin.lastInteractionAt
    ? (Date.now() - new Date(twin.lastInteractionAt).getTime()) / 86400000
    : 999;

  let action;
  if (twin.openOpportunities?.length) {
    action = {
      type: 'advance_opportunity',
      summary: `Follow up on ${twin.openOpportunities.length} open opportunity(ies)`,
      priority: 8,
    };
  } else if (daysSince > 21) {
    action = {
      type: 'reengage',
      summary: 'No interaction in 21+ days — send value touchpoint',
      priority: 6,
    };
  } else if (daysSince > 7) {
    action = {
      type: 'check_in',
      summary: 'Weekly check-in / soft follow-up',
      priority: 4,
    };
  } else {
    action = {
      type: 'monitor',
      summary: 'Relationship healthy — keep monitoring',
      priority: 2,
    };
  }

  setNextBestAction(clientId, action);
  return action;
}



/** Sync Nexora prospect/client context into this tenant's Client Twins in bounded batches. */
export function syncTwinsFromNexora(clients = []) {
  if (!Array.isArray(clients) || clients.length > 100) throw new Error('clients must be an array with at most 100 entries.');
  const twins = [];
  const errors = [];
  for (const input of clients) {
    const clientId = String(input?.clientId || '').trim().slice(0, 160);
    if (!clientId) { errors.push({ clientId: null, error: 'clientId is required.' }); continue; }
    try {
      const existing = getOrCreateTwin({ clientId });
      const now = new Date().toISOString();
      const history = [{ id: nanoid(8), type: 'nexora_client_synced', source: 'nexora', at: now }, ...(existing.history || [])].slice(0, 100);
      const preferences = {
        ...(input.preferences || {}),
        identifiedNeed: String(input.identifiedNeed || '').slice(0, 1200) || undefined,
        serviceFit: String(input.serviceFit || '').slice(0, 1200) || undefined,
        pipelineStatus: String(input.pipelineStatus || '').slice(0, 80) || undefined,
        leadScore: Number.isFinite(Number(input.leadScore)) ? Number(input.leadScore) : undefined,
        leadGrade: String(input.leadGrade || '').slice(0, 8) || undefined,
        source: 'nexora',
      };
      const twin = updateTwin(clientId, {
        name: String(input.name || input.clientName || existing.name).slice(0, 200),
        country: String(input.country || existing.country || '').slice(0, 100) || null,
        sector: String(input.sector || existing.sector || '').slice(0, 120) || null,
        website: String(input.website || existing.website || '').slice(0, 500) || null,
        contact: { ...(existing.contact || {}), email: String(input.email || existing.contact?.email || '').slice(0, 250) || null, phone: String(input.phone || existing.contact?.phone || '').slice(0, 80) || null },
        preferences,
        riskFlags: Array.isArray(input.riskFlags) ? input.riskFlags.map((value) => String(value).slice(0, 120)).slice(0, 20) : (existing.riskFlags || []),
        metadata: { ...(existing.metadata || {}), source: 'nexora', externalUpdatedAt: input.updatedAt || null },
        lastInteractionAt: input.lastInteractionAt || existing.lastInteractionAt || null,
        history,
      }, { skipVector: true });
      twins.push(twin);
    } catch (error) {
      errors.push({ clientId, error: error?.message || String(error) });
    }
  }
  return { synced: twins.length, failed: errors.length, clientIds: twins.map((twin) => twin.id), errors, twins };
}

export function listTwins({ limit = 50 } = {}) {
  const index = kv.get('miracle:twin:index') || [];
  return index.slice(0, limit).map((id) => kv.get(`${TWIN_PREFIX}${id}`)).filter(Boolean);
}

export function searchTwins(query, { limit = 10 } = {}) {
  const hits = vectorQuery({ namespace: 'clients', query, limit });
  return hits.map((h) => kv.get(`${TWIN_PREFIX}${h.id}`)).filter(Boolean);
}
