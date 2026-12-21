// domain/mobile-money.js
// Mobile Money & Local Payment Awareness for East Africa.
// Invoice + follow-up guidance (no actual payment initiation — policy safe).

export const MOBILE_MONEY_PROVIDERS = Object.freeze({
  TZ: [
    { id: 'mpesa-tz', name: 'M-Pesa (Vodacom TZ)', country: 'TZ', rails: ['ussd', 'app', 'api'] },
    { id: 'mixx', name: 'Mixx by Yas', country: 'TZ', rails: ['ussd', 'app'] },
    { id: 'tigopesa', name: 'Tigo Pesa', country: 'TZ', rails: ['ussd', 'app'] },
    { id: 'airtel-money-tz', name: 'Airtel Money TZ', country: 'TZ', rails: ['ussd', 'app'] },
    { id: 'halo-pesa', name: 'HaloPesa', country: 'TZ', rails: ['ussd', 'app'] },
  ],
  KE: [
    { id: 'mpesa-ke', name: 'M-Pesa (Safaricom)', country: 'KE', rails: ['ussd', 'app', 'api', 'paybill', 'till'] },
    { id: 'airtel-money-ke', name: 'Airtel Money KE', country: 'KE', rails: ['ussd', 'app'] },
  ],
  UG: [
    { id: 'mtn-momo-ug', name: 'MTN MoMo UG', country: 'UG', rails: ['ussd', 'app', 'api'] },
    { id: 'airtel-money-ug', name: 'Airtel Money UG', country: 'UG', rails: ['ussd', 'app'] },
  ],
});

export function listProviders(country) {
  if (!country) return Object.values(MOBILE_MONEY_PROVIDERS).flat();
  return MOBILE_MONEY_PROVIDERS[String(country).toUpperCase()] || [];
}

/**
 * Suggest payment instructions block for an invoice (draft only).
 */
export function buildPaymentInstructions({
  country = 'TZ',
  preferredProvider = null,
  amount = null,
  currency = null,
  businessName = 'Our Business',
  accountHint = null,
} = {}) {
  const providers = listProviders(country);
  const primary = preferredProvider
    ? providers.find((p) => p.id === preferredProvider) || providers[0]
    : providers[0];

  const defaultCurrency = country === 'KE' ? 'KES' : country === 'UG' ? 'UGX' : 'TZS';
  const cur = currency || defaultCurrency;

  return {
    country: String(country).toUpperCase(),
    currency: cur,
    amount,
    primaryProvider: primary || null,
    alternativeProviders: providers.filter((p) => p.id !== primary?.id),
    customerInstructions: [
      primary
        ? `Lipa kupitia ${primary.name}${accountHint ? ` — account/till: ${accountHint}` : ' (tutakutumia namba kamili)'}.`
        : 'Tutakutumia maelezo ya malipo ya mobile money.',
      amount != null ? `Kiasi: ${Number(amount).toLocaleString()} ${cur}` : 'Kiasi kitaonekana kwenye ankara.',
      'Baada ya kulipa, tuma screenshot au reference number kwa uhakiki.',
      'Keep the confirmation message until payment is verified.',
    ],
    businessChecklist: [
      'Verify settlement account / till / paybill is active',
      'Record expected reference pattern',
      'Do not mark invoice PAID until confirmation is verified',
      'Follow up after 24h if no confirmation',
    ],
    followUpTemplates: {
      sw: `Habari, tunakumbusha ankara ya ${businessName}. Unaweza kulipa kwa mobile money. Tafadhali tudhibitishie baada ya malipo.`,
      en: `Hi, this is a friendly reminder for your invoice from ${businessName}. You can pay via mobile money. Please share the confirmation after payment.`,
    },
    policyNote: 'This module prepares instructions only. It does not initiate charges, transfers, or withdraw funds.',
  };
}

/**
 * Detect likely mobile-money intent from free text.
 */
export function detectMobileMoneyIntent(text = '') {
  const t = String(text).toLowerCase();
  const hits = [];
  if (/m-?pesa|mpesa/.test(t)) hits.push('mpesa');
  if (/mixx|yas/.test(t)) hits.push('mixx');
  if (/tigo\s*pesa|tigopesa/.test(t)) hits.push('tigopesa');
  if (/airtel\s*money/.test(t)) hits.push('airtel-money');
  if (/momo|mtn/.test(t)) hits.push('mtn-momo');
  if (/lipa|malipo|paybill|till number|ussd/.test(t)) hits.push('general-mm');
  return {
    detected: hits.length > 0,
    providers: hits,
    suggestInstructions: hits.length > 0,
  };
}
