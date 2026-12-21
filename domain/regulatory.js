// domain/regulatory.js
// Regulatory Radar — track policy/legal changes affecting clients (TZ, KE, UG).

import { nanoid } from 'nanoid';
import { kv } from '../database/index.js';
import { recordSignal } from '../agents/memory.js';
import { vectorUpsert, vectorQuery } from '../cloudflare/runtime.js';

const REG_PREFIX = 'domain:reg:';

export const REGULATORY_AREAS = Object.freeze([
  'tax',
  'data_protection',
  'procurement',
  'telecom',
  'fintech',
  'labor',
  'company_registration',
  'import_export',
]);

export function saveRegulatoryUpdate(raw = {}) {
  const id = raw.id || nanoid(10);
  const item = {
    id,
    title: raw.title || 'Regulatory update',
    country: (raw.country || 'TZ').toUpperCase(),
    area: raw.area || 'general',
    summary: raw.summary || '',
    effectiveDate: raw.effectiveDate || null,
    sourceUrl: raw.sourceUrl || null,
    impact: raw.impact || 'medium', // low | medium | high
    affectedSectors: raw.affectedSectors || [],
    at: new Date().toISOString(),
  };
  kv.set(`${REG_PREFIX}${id}`, item);
  const index = kv.get('domain:reg:index') || [];
  if (!index.includes(id)) {
    index.unshift(id);
    kv.set('domain:reg:index', index.slice(0, 200));
  }
  vectorUpsert({
    id,
    namespace: 'regulatory',
    text: `${item.title} ${item.summary} ${item.country} ${item.area}`,
    metadata: { country: item.country, area: item.area, impact: item.impact },
  });
  if (item.impact === 'high') {
    recordSignal({
      agentId: 'mon-regulatory',
      type: 'news',
      summary: `High-impact regulation: ${item.title} (${item.country})`,
      data: { regulatoryId: id },
      severity: 'warn',
    });
  }
  return item;
}

export function listRegulatoryUpdates({ country, area, limit = 30 } = {}) {
  const index = kv.get('domain:reg:index') || [];
  let items = index.map((id) => kv.get(`${REG_PREFIX}${id}`)).filter(Boolean);
  if (country) items = items.filter((i) => i.country === String(country).toUpperCase());
  if (area) items = items.filter((i) => i.area === area);
  return items.slice(0, limit);
}

export function searchRegulatory(query, { limit = 10 } = {}) {
  const hits = vectorQuery({ namespace: 'regulatory', query, limit });
  return hits.map((h) => kv.get(`${REG_PREFIX}${h.id}`)).filter(Boolean);
}

export function assessClientImpact(clientProfile = {}, { limit = 10 } = {}) {
  const country = clientProfile.country;
  const sector = clientProfile.sector;
  let updates = listRegulatoryUpdates({ country, limit: 50 });
  if (sector) {
    updates = updates.filter(
      (u) =>
        !u.affectedSectors?.length ||
        u.affectedSectors.some((s) => String(s).toLowerCase().includes(String(sector).toLowerCase())),
    );
  }
  return updates.slice(0, limit).map((u) => ({
    ...u,
    relevance:
      u.impact === 'high' ? 0.9 : u.impact === 'medium' ? 0.6 : 0.3,
  }));
}
