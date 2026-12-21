// miracle/opportunity-radar.js
// Proactive Opportunity Radar — alerts before the user asks.

import { nanoid } from 'nanoid';
import { kv } from '../database/index.js';
import { listTenders, buildProposalOutline } from '../domain/tenders.js';
import { listTwins, setNextBestAction, recordTwinEvent } from './client-twin.js';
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

export function listRadarOpportunities({ limit = 20 } = {}) {
  const index = kv.get('miracle:radar:index') || [];
  return index.slice(0, limit).map((id) => kv.get(`${RADAR_PREFIX}${id}`)).filter(Boolean);
}
