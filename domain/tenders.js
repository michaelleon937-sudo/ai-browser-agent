// domain/tenders.js
// Tender Intelligence Engine — East Africa government tenders (TZ, KE, UG).
// Parses eligibility, builds proposal outline + pricing draft structure.

import { nanoid } from 'nanoid';
import { kv } from '../database/index.js';
import { vectorUpsert, vectorQuery } from '../cloudflare/runtime.js';
import { recordSignal } from '../agents/memory.js';

const TENDER_PREFIX = 'domain:tender:';

/** Known portal hints (for research agents / monitors) */
export const TENDER_SOURCES = Object.freeze({
  TZ: [
    { name: 'TANePS', url: 'https://www.taneps.go.tz', country: 'TZ' },
    { name: 'PPRA', url: 'https://www.ppra.go.tz', country: 'TZ' },
  ],
  KE: [
    { name: 'IFMIS / PPIP', url: 'https://tenders.go.ke', country: 'KE' },
    { name: 'PPRA Kenya', url: 'https://ppra.go.ke', country: 'KE' },
  ],
  UG: [
    { name: 'UGANDA GPP', url: 'https://www.ppda.go.ug', country: 'UG' },
  ],
});

/**
 * Normalize a raw tender record (from scrape/search) into structured form.
 */
export function normalizeTender(raw = {}) {
  const id = raw.id || nanoid(12);
  return {
    id,
    title: raw.title || 'Untitled tender',
    country: (raw.country || 'TZ').toUpperCase(),
    buyer: raw.buyer || raw.procuringEntity || null,
    category: raw.category || raw.sector || null,
    deadline: raw.deadline || raw.closingDate || null,
    publishedAt: raw.publishedAt || null,
    valueEstimate: raw.valueEstimate || raw.budget || null,
    currency: raw.currency || 'TZS',
    eligibility: raw.eligibility || [],
    requirements: raw.requirements || [],
    sourceUrl: raw.sourceUrl || null,
    sourceName: raw.sourceName || null,
    rawText: raw.rawText || raw.description || null,
    status: raw.status || 'OPEN',
    createdAt: new Date().toISOString(),
  };
}

export function saveTender(raw) {
  const tender = normalizeTender(raw);
  kv.set(`${TENDER_PREFIX}${tender.id}`, tender);
  const index = kv.get('domain:tender:index') || [];
  if (!index.includes(tender.id)) {
    index.unshift(tender.id);
    kv.set('domain:tender:index', index.slice(0, 300));
  }
  vectorUpsert({
    id: tender.id,
    namespace: 'tenders',
    text: `${tender.title} ${tender.buyer || ''} ${tender.category || ''} ${tender.country} ${tender.rawText || ''}`,
    metadata: { country: tender.country, deadline: tender.deadline, buyer: tender.buyer },
  });
  recordSignal({
    agentId: 'mon-tenders-tz',
    type: 'opportunity',
    summary: `Tender saved: ${tender.title} (${tender.country})`,
    data: { tenderId: tender.id, country: tender.country },
    severity: 'info',
  });
  return tender;
}

export function getTender(id) {
  return kv.get(`${TENDER_PREFIX}${id}`) || null;
}

export function listTenders({ country, limit = 30 } = {}) {
  const index = kv.get('domain:tender:index') || [];
  let items = index.map((id) => getTender(id)).filter(Boolean);
  if (country) items = items.filter((t) => t.country === String(country).toUpperCase());
  return items.slice(0, limit);
}

/**
 * Eligibility check against a simple company profile.
 */
export function checkEligibility(tender, companyProfile = {}) {
  const issues = [];
  const passed = [];
  const elig = tender.eligibility || [];

  if (companyProfile.country && tender.country && companyProfile.country !== tender.country) {
    issues.push({ code: 'country_mismatch', message: `Tender is ${tender.country}, company is ${companyProfile.country}` });
  } else {
    passed.push('country');
  }

  if (elig.some((e) => /sme|small/i.test(String(e))) && companyProfile.isSME === false) {
    issues.push({ code: 'sme_preference', message: 'Tender prefers SMEs' });
  }

  if (elig.some((e) => /local|citizen/i.test(String(e))) && companyProfile.isLocal === false) {
    issues.push({ code: 'local_preference', message: 'Local/citizen preference detected' });
  }

  if (tender.deadline) {
    const dl = new Date(tender.deadline);
    if (!Number.isNaN(dl.getTime()) && dl < new Date()) {
      issues.push({ code: 'deadline_passed', message: 'Deadline has passed' });
    } else {
      passed.push('deadline_open');
    }
  }

  const eligible = issues.filter((i) => i.code === 'deadline_passed').length === 0;
  return {
    eligible,
    score: Math.max(0, 1 - issues.length * 0.2),
    issues,
    passed,
    recommendation: eligible
      ? issues.length
        ? 'Eligible with caveats — review issues'
        : 'Eligible — proceed to proposal outline'
      : 'Not eligible or closed',
  };
}

/**
 * Build proposal outline + pricing draft structure (not a final bid).
 */
export function buildProposalOutline(tender, companyProfile = {}) {
  const eligibility = checkEligibility(tender, companyProfile);
  const outline = {
    tenderId: tender.id,
    title: `Proposal: ${tender.title}`,
    country: tender.country,
    sections: [
      { id: 'cover', title: 'Cover Letter', notes: 'Reference tender number, express interest, local capacity' },
      { id: 'understanding', title: 'Understanding of Requirements', notes: 'Restate scope in own words' },
      { id: 'approach', title: 'Technical Approach & Methodology', notes: 'Phased delivery, QA, local team' },
      { id: 'team', title: 'Team & Local Presence', notes: 'Key staff, partners, East Africa footprint' },
      { id: 'experience', title: 'Relevant Experience', notes: 'Similar public sector / regional work' },
      { id: 'compliance', title: 'Compliance & Certificates', notes: 'TIN, BRELA/URSB, tax clearance, PPRA registration if required' },
      { id: 'pricing', title: 'Pricing Schedule', notes: 'Itemized; currency ' + (tender.currency || 'TZS') },
      { id: 'timeline', title: 'Delivery Timeline', notes: 'Aligned to tender milestones' },
    ],
    pricingDraft: {
      currency: tender.currency || 'TZS',
      lineItems: [
        { item: 'Discovery & requirements', unit: 'lot', qty: 1, unitPrice: null },
        { item: 'Implementation / delivery', unit: 'lot', qty: 1, unitPrice: null },
        { item: 'Training & handover', unit: 'lot', qty: 1, unitPrice: null },
        { item: 'Support (optional)', unit: 'month', qty: 3, unitPrice: null },
      ],
      notes: [
        'Fill unit prices after scope confirmation',
        'Include VAT/tax treatment per country rules',
        'Consider mobile money settlement terms if allowed',
      ],
      total: null,
    },
    eligibility,
    nextActions: [
      'Confirm registration on relevant portal',
      'Collect compliance documents',
      'Assign proposal writer agent + financial agent',
      'Human review before submission',
    ],
    disclaimer: 'Draft outline only — not a submitted bid. Human approval required before any tender submission.',
    createdAt: new Date().toISOString(),
  };
  return outline;
}

export function searchTenders(query, { country, limit = 10 } = {}) {
  const vectorHits = vectorQuery({ namespace: 'tenders', query, limit: limit * 2 });
  let items = vectorHits.map((h) => getTender(h.id)).filter(Boolean);
  if (country) items = items.filter((t) => t.country === String(country).toUpperCase());
  if (!items.length) {
    items = listTenders({ country, limit });
  }
  return items.slice(0, limit);
}
