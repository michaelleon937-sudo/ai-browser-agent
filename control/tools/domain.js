// control/tools/domain.js
// East Africa domain magic tools.

import {
  saveTender,
  getTender,
  listTenders,
  checkEligibility,
  buildProposalOutline,
  searchTenders,
  TENDER_SOURCES,
} from '../../domain/tenders.js';
import {
  listProviders,
  buildPaymentInstructions,
  detectMobileMoneyIntent,
} from '../../domain/mobile-money.js';
import {
  detectLanguage,
  pickResponseLanguage,
  bilingualShell,
  phrase,
} from '../../domain/dual-brain.js';
import {
  upsertNode,
  linkNodes,
  neighbors,
  searchGraph,
  getGraphStats,
} from '../../domain/business-graph.js';
import {
  saveRegulatoryUpdate,
  listRegulatoryUpdates,
  searchRegulatory,
  assessClientImpact,
} from '../../domain/regulatory.js';
import { getCloudflareArchitecture, vectorQuery, vectorUpsert, enqueueContinuousTick, processTickQueue } from '../../cloudflare/runtime.js';

export const domainTools = {
  async 'domain.tenders.list'(args = {}) {
    return { ok: true, tenders: listTenders({ country: args.country, limit: args.limit || 30 }), sources: TENDER_SOURCES };
  },
  async 'domain.tenders.save'(args = {}) {
    return { ok: true, tender: saveTender(args) };
  },
  async 'domain.tenders.get'(args = {}) {
    const tender = getTender(args.id || args.tenderId);
    if (!tender) { const err = new Error('tender not found'); err.status = 404; throw err; }
    return { ok: true, tender };
  },
  async 'domain.tenders.search'(args = {}) {
    return { ok: true, tenders: searchTenders(args.query || '', { country: args.country, limit: args.limit || 10 }) };
  },
  async 'domain.tenders.eligibility'(args = {}) {
    const tender = getTender(args.tenderId) || args.tender;
    if (!tender) { const err = new Error('tender required'); err.status = 400; throw err; }
    return { ok: true, eligibility: checkEligibility(tender, args.companyProfile || {}) };
  },
  async 'domain.tenders.proposal_outline'(args = {}) {
    const tender = getTender(args.tenderId) || args.tender;
    if (!tender) { const err = new Error('tender required'); err.status = 400; throw err; }
    return { ok: true, outline: buildProposalOutline(tender, args.companyProfile || {}) };
  },

  async 'domain.mobile_money.providers'(args = {}) {
    return { ok: true, providers: listProviders(args.country) };
  },
  async 'domain.mobile_money.instructions'(args = {}) {
    return { ok: true, instructions: buildPaymentInstructions(args) };
  },
  async 'domain.mobile_money.detect'(args = {}) {
    return { ok: true, ...detectMobileMoneyIntent(args.text || args.body || '') };
  },

  async 'domain.language.detect'(args = {}) {
    return { ok: true, language: detectLanguage(args.text || '') };
  },
  async 'domain.language.shell'(args = {}) {
    return {
      ok: true,
      language: pickResponseLanguage(args),
      shell: bilingualShell({
        purpose: args.purpose || 'followUp',
        lang: pickResponseLanguage(args),
        businessName: args.businessName || '',
      }),
      phrase: args.key ? phrase(args.key, pickResponseLanguage(args)) : null,
    };
  },

  async 'domain.graph.upsert'(args = {}) {
    return { ok: true, node: upsertNode(args) };
  },
  async 'domain.graph.link'(args = {}) {
    return { ok: true, edge: linkNodes(args) };
  },
  async 'domain.graph.neighbors'(args = {}) {
    return { ok: true, neighbors: neighbors(args.nodeId || args.id, { type: args.type, limit: args.limit }) };
  },
  async 'domain.graph.search'(args = {}) {
    return { ok: true, nodes: searchGraph(args.query || '', { limit: args.limit || 10 }), stats: getGraphStats() };
  },

  async 'domain.regulatory.list'(args = {}) {
    return { ok: true, updates: listRegulatoryUpdates({ country: args.country, area: args.area, limit: args.limit }) };
  },
  async 'domain.regulatory.save'(args = {}) {
    return { ok: true, update: saveRegulatoryUpdate(args) };
  },
  async 'domain.regulatory.search'(args = {}) {
    return { ok: true, updates: searchRegulatory(args.query || '', { limit: args.limit || 10 }) };
  },
  async 'domain.regulatory.impact'(args = {}) {
    return { ok: true, impacts: assessClientImpact(args.clientProfile || args, { limit: args.limit || 10 }) };
  },

  async 'cloudflare.architecture'(args = {}) {
    return { ok: true, architecture: getCloudflareArchitecture() };
  },
  async 'cloudflare.vector.query'(args = {}) {
    return { ok: true, hits: vectorQuery({ namespace: args.namespace || 'default', query: args.query || '', limit: args.limit || 5 }) };
  },
  async 'cloudflare.vector.upsert'(args = {}) {
    return { ok: true, doc: vectorUpsert(args) };
  },
  async 'cloudflare.queue.tick'(args = {}) {
    if (args.agentId) {
      return { ok: true, message: enqueueContinuousTick(args.agentId, args.payload || {}) };
    }
    return { ok: true, results: await processTickQueue({ max: args.max || 10 }) };
  },
};
