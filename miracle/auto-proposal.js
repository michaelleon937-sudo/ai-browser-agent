// miracle/auto-proposal.js
// Auto-Proposal from Website Visit — structured pipeline (browser analysis → sample → proposal draft).
// Does not send anything externally; approval still required.

import { nanoid } from 'nanoid';
import { kv } from '../database/index.js';

const AUTO_PREFIX = 'miracle:autoprop:';

/**
 * Build an auto-proposal package from a prospect website URL + optional extracted content.
 * In production, call browser tools first; here we accept pre-extracted signals.
 */
export function buildAutoProposal({
  url,
  businessName = null,
  industry = null,
  location = null,
  extracted = {},
  gaps = [],
} = {}) {
  if (!url) throw new Error('url required');

  const id = nanoid(12);
  const name = businessName || extracted.businessName || new URL(url).hostname.replace(/^www\./, '');
  const observedProblems = Array.isArray(extracted.observedProblems)
    ? extracted.observedProblems.map((item) => String(item).trim()).filter(Boolean).slice(0, 8)
    : [];
  const hypothesisProblems = (gaps.length ? gaps : [
    'Unclear primary call-to-action',
    'Mobile experience may need improvement',
    'Limited trust signals (testimonials, certifications)',
    'Contact / WhatsApp path not prominent',
  ]).map((item) => String(item).trim()).filter(Boolean);

  const evidenceClass = observedProblems.length ? 'observed' : 'hypothesis';
  const identifiedProblems = observedProblems.length ? observedProblems : hypothesisProblems;

  const recommendedServices = [
    'Landing page / homepage redesign',
    'Clear service packaging + pricing cues',
    'Mobile-first UX + speed',
    'Lead capture + WhatsApp integration',
  ];

  const sampleBrief = {
    type: 'website_sample',
    prospect: name,
    url,
    industry: industry || extracted.industry || 'professional',
    location: location || extracted.location || null,
    goals: ['increase inquiries', 'clarify offer', 'build trust'],
    pages: ['Home', 'Services', 'About', 'Contact'],
  };

  const proposalDraft = {
    title: `Digital growth proposal for ${name}`,
    pitch: `${name} has a solid foundation online. We recommend tightening messaging, mobile UX, and lead capture to convert more visitors into conversations.`,
    problems: identifiedProblems,
    services: recommendedServices,
    suggestedPackage: 'Starter Growth Package',
    estimatedTimeline: '2–4 weeks',
    nextStep: 'Approve sample direction → produce full mockups → human review before client send',
    requiresHumanApproval: true,
    externalDelivery: 'blocked_pending_approval',
    evidenceClass,
  };

  const pack = {
    id,
    url,
    businessName: name,
    sampleBrief,
    proposalDraft,
    identifiedProblems,
    evidenceClass,
    observed: evidenceClass === 'observed',
    recommendedServices,
    status: 'DRAFT',
    externalSend: false,
    createdAt: new Date().toISOString(),
  };

  kv.set(`${AUTO_PREFIX}${id}`, pack);
  const index = kv.get('miracle:autoprop:index') || [];
  index.unshift(id);
  kv.set('miracle:autoprop:index', index.slice(0, 100));

  return pack;
}

export function getAutoProposal(id) {
  return kv.get(`${AUTO_PREFIX}${id}`) || null;
}

export function listAutoProposals({ limit = 20 } = {}) {
  const index = kv.get('miracle:autoprop:index') || [];
  return index.slice(0, limit).map((id) => getAutoProposal(id)).filter(Boolean);
}
