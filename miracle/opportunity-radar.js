// miracle/opportunity-radar.js
// Proactive Opportunity Radar — alerts before the user asks.

import { nanoid } from 'nanoid';
import { kv } from '../database/index.js';
import { listTenders, buildProposalOutline } from '../domain/tenders.js';
import { listTwins, getOrCreateTwin, updateTwin, setNextBestAction, recordTwinEvent } from './client-twin.js';
import { recordSignal } from '../agents/memory.js';
import { getRecentSignals } from '../agents/memory.js';

const RADAR_PREFIX = 'miracle:radar:';

/**
 * Scan tenders + twins and produce proactive opportunities.
 */
export function runOpportunityRadar({ country = null, limit = 10 } = {}) {
  const opportunities = [];
  const tenders = listTenders({ country, limit: 30 });
  const twins = listTwins({ limit: 50 });

  for (const tender of tenders) {
    // Match tender to twins by country/sector keywords
    for (const twin of twins) {
      const countryMatch = !twin.country || !tender.country || twin.country === tender.country;
      const sectorMatch =
        !twin.sector ||
        !tender.category ||
        String(tender.category).toLowerCase().includes(String(twin.sector).toLowerCase()) ||
        String(tender.title).toLowerCase().includes(String(twin.sector).toLowerCase());

      if (countryMatch && sectorMatch) {
        const id = nanoid(10);
        const outline = buildProposalOutline(tender, {
          country: twin.country,
          isLocal: true,
          isSME: true,
        });
        const opp = {
          id,
          type: 'tender_match',
          title: tender.title,
          clientId: twin.id,
          clientName: twin.name,
          tenderId: tender.id,
          country: tender.country,
          summary: `Tender "${tender.title}" may fit client ${twin.name}`,
          proposalOutlineReady: true,
          eligibility: outline.eligibility,
          priority: outline.eligibility?.eligible ? 8 : 4,
          at: new Date().toISOString(),
        };
        opportunities.push(opp);
        kv.set(`${RADAR_PREFIX}${id}`, opp);
        setNextBestAction(twin.id, {
          type: 'review_tender_match',
          summary: opp.summary,
          tenderId: tender.id,
          radarId: id,
          priority: opp.priority,
        });
        recordTwinEvent(twin.id, { type: 'radar_match', tenderId: tender.id, radarId: id });
      }
    }
  }

  // Also surface recent high signals
  const signals = getRecentSignals({ limit: 20 }).filter(
    (s) => s.type === 'opportunity' || s.severity === 'warn',
  );
  for (const s of signals.slice(0, 5)) {
    opportunities.push({
      id: nanoid(8),
      type: 'signal',
      title: s.summary,
      summary: s.summary,
      priority: s.severity === 'warn' ? 7 : 5,
      at: s.at,
      data: s.data,
    });
  }

  opportunities.sort((a, b) => (b.priority || 0) - (a.priority || 0));
  const top = opportunities.slice(0, limit);

  if (top.length) {
    recordSignal({
      agentId: 'monitor-opportunities',
      type: 'opportunity',
      summary: `Radar found ${top.length} proactive opportunity(ies)`,
      data: { count: top.length, topIds: top.map((o) => o.id) },
      severity: 'info',
    });
  }

  const index = kv.get('miracle:radar:index') || [];
  for (const o of top) {
    if (o.id && !index.includes(o.id)) index.unshift(o.id);
  }
  kv.set('miracle:radar:index', index.slice(0, 200));

  return {
    at: new Date().toISOString(),
    count: top.length,
    opportunities: top,
  };
}


/**
 * Import a Nexora opportunity into this tenant's Radar and link it to the Client Twin.
 * Repeated imports of the same externalId update the existing record instead of duplicating it.
 */
export function ingestNexoraOpportunity(input = {}) {
  const externalId = String(input.externalId || '').trim().slice(0, 160);
  const title = String(input.title || '').trim().slice(0, 240);
  if (!externalId || !title) throw new Error('externalId and title are required for opportunity ingestion.');
  const index = kv.get('miracle:radar:index') || [];
  let existing = null;
  for (const candidateId of index) {
    const candidate = kv.get(`${RADAR_PREFIX}${candidateId}`);
    if (candidate?.source === 'nexora' && candidate.externalId === externalId) { existing = candidate; break; }
  }
  const id = existing?.id || nanoid(10);
  const evidenceUrls = Array.isArray(input.evidenceUrls)
    ? input.evidenceUrls.map((value) => String(value).trim()).filter((value) => value.startsWith('https://') || value.startsWith('http://')).slice(0, 20)
    : [];
  const opp = {
    ...(existing || {}),
    id,
    externalId,
    source: 'nexora',
    type: 'nexora_opportunity',
    title,
    clientId: input.clientId ? String(input.clientId).slice(0, 160) : null,
    clientName: String(input.clientName || '').trim().slice(0, 200) || null,
    country: String(input.country || '').trim().slice(0, 100) || null,
    sector: String(input.sector || '').trim().slice(0, 120) || null,
    summary: String(input.summary || '').trim().slice(0, 4000),
    stage: String(input.stage || 'discovered').slice(0, 80),
    estimatedValue: Number.isFinite(Number(input.estimatedValue)) ? Number(input.estimatedValue) : null,
    currency: String(input.currency || 'TZS').slice(0, 8),
    priority: Math.min(10, Math.max(1, Number(input.priority) || 5)),
    sourceUrl: evidenceUrls[0] || null,
    evidenceUrls,
    status: 'open',
    importedAt: existing?.importedAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  kv.set(`${RADAR_PREFIX}${id}`, opp);
  if (!index.includes(id)) index.unshift(id);
  kv.set('miracle:radar:index', index.slice(0, 200));
  if (opp.clientId) {
    const twin = getOrCreateTwin({ clientId: opp.clientId, name: opp.clientName || opp.clientId, country: opp.country, sector: opp.sector });
    const now = new Date().toISOString();
    const openOpportunities = [...new Set([...(twin.openOpportunities || []), id])].slice(0, 100);
    const history = [{ id: nanoid(8), type: 'nexora_opportunity_imported', opportunityId: id, externalId, source: 'nexora', at: now }, ...(twin.history || [])].slice(0, 100);
    updateTwin(opp.clientId, {
      name: opp.clientName || twin.name,
      country: opp.country || twin.country,
      sector: opp.sector || twin.sector,
      openOpportunities,
      nextBestAction: { type: 'review_opportunity', summary: `Review ${opp.title}`, opportunityId: id, priority: opp.priority, at: now },
      history,
    }, { skipVector: true });
  }
  return { id, created: !existing, opportunity: opp };
}


export function ingestNexoraOpportunities(inputs = []) {
  if (!Array.isArray(inputs) || inputs.length > 100) throw new Error('opportunities must be an array with at most 100 entries.');
  const items = [];
  const errors = [];
  for (const input of inputs) {
    try {
      const result = ingestNexoraOpportunity(input);
      items.push({ externalId: result.opportunity.externalId, id: result.id, created: result.created });
    } catch (error) {
      errors.push({ externalId: String(input?.externalId || '').slice(0, 160), error: error?.message || String(error) });
    }
  }
  return { received: inputs.length, created: items.filter((item) => item.created).length, updated: items.filter((item) => !item.created).length, failed: errors.length, items, errors };
}

export function listRadarOpportunities({ limit = 20 } = {}) {
  const index = kv.get('miracle:radar:index') || [];
  return index.slice(0, limit).map((id) => kv.get(`${RADAR_PREFIX}${id}`)).filter(Boolean);
}
