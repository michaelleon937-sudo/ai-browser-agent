// domain/dual-brain.js
// Swahili + English Dual-Brain — language routing and bilingual templates.

export function detectLanguage(text = '') {
  const t = String(text).toLowerCase();
  const swHints = [
    'habari', 'asante', 'tafadhali', 'naomba', 'karibu', 'sawa', 'ndiyo', 'hapana',
    'bei', 'huduma', 'mteja', 'malipo', 'ankara', 'leo', 'kesho', 'asubuhi',
    'biashara', 'kampuni', 'tunatoa', 'tunaweza', 'shilingi', 'tanzania', 'kenya', 'uganda',
  ];
  let swScore = 0;
  for (const h of swHints) if (t.includes(h)) swScore += 1;
  if (swScore >= 2) return 'sw';
  if (swScore === 1 && t.split(/\s+/).length < 12) return 'sw';
  return 'en';
}

export function pickResponseLanguage({ inboundText, preferred, clientLanguage } = {}) {
  if (preferred === 'sw' || preferred === 'en') return preferred;
  if (clientLanguage === 'sw' || clientLanguage === 'en') return clientLanguage;
  return detectLanguage(inboundText || '');
}

/** Bilingual phrase bank for agents */
export const PHRASES = Object.freeze({
  greeting: {
    sw: 'Habari, asante kwa kuwasiliana nasi.',
    en: 'Hello, thank you for reaching out.',
  },
  followUp: {
    sw: 'Tunakumbusha kuhusu ombi lako — tunaweza kuendelea?',
    en: 'Just following up on your request — shall we proceed?',
  },
  proposalReady: {
    sw: 'Tumeandaa pendekezo/draft — tafadhali pitia kabla hatujaendelea.',
    en: 'We have prepared a proposal draft — please review before we proceed.',
  },
  needInfo: {
    sw: 'Tunahitaji maelezo kidogo zaidi ili tukuhudumie vizuri.',
    en: 'We need a bit more information to serve you well.',
  },
  paymentReminder: {
    sw: 'Tafadhali kamilisha malipo ili tuendelee na utoaji wa huduma.',
    en: 'Please complete payment so we can proceed with delivery.',
  },
  approvalRequired: {
    sw: 'Hatua hii inahitaji idhini ya binadamu kabla ya kutumwa nje.',
    en: 'This step requires human approval before any external send.',
  },
});

export function phrase(key, lang = 'en') {
  const p = PHRASES[key];
  if (!p) return null;
  return p[lang] || p.en;
}

/**
 * Build a bilingual outreach draft shell (content still filled by creative/sales agents).
 */
export function bilingualShell({ purpose = 'followUp', lang = 'en', businessName = '' } = {}) {
  const l = lang === 'sw' ? 'sw' : 'en';
  return {
    language: l,
    opening: phrase(purpose === 'proposal' ? 'proposalReady' : purpose, l),
    closing:
      l === 'sw'
        ? `Asante.${businessName ? ` — Timu ya ${businessName}` : ''}`
        : `Thank you.${businessName ? ` — The ${businessName} Team` : ''}`,
    safetyNote: phrase('approvalRequired', l),
  };
}

/**
 * Annotate agent output with language metadata for downstream routing.
 */
export function withLanguageMeta(payload, { lang, inboundText } = {}) {
  const detected = lang || detectLanguage(inboundText || payload?.body || '');
  return {
    ...payload,
    language: detected,
    dualBrain: true,
  };
}
