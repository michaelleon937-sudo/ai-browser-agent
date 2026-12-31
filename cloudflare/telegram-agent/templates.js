const TEMPLATES = Object.freeze({
  welcome: { sw: 'Karibu Nexora Intelligence. Tunasaidia biashara kukua kupitia teknolojia, AI, automation na mifumo ya kisasa ya kidijitali.\nChagua hatua unayotaka kuanza nayo.', en: 'Welcome to Nexora Intelligence. We help businesses grow through technology, AI, automation and modern digital systems.\nChoose how you would like to begin.', buttons: 'main' },
  first_time_onboarding: { sw: 'Karibu {customerName}. Nipo hapa kukusaidia kutambua suluhisho linalofaa biashara yako. Unaweza kuchunguza huduma, kuomba ushauri au kuwasilisha ombi la quotation.', en: 'Welcome, {customerName}. I can help identify a suitable solution for your business. You can explore services, request a consultation or ask for a quotation.', buttons: 'main' },
  returning_customer: { sw: 'Karibu tena {customerName}. Tuendelee pale tulipoishia. Unaweza kuangalia hatua ya huduma yako au kupata msaada zaidi.', en: 'Welcome back, {customerName}. We can continue where we left off. You can check your service progress or request further support.', buttons: 'returning' },
  service_discovery: { sw: 'Nexora husaidia biashara kutengeneza website, kuboresha upatikanaji wa wateja, kuendesha mawasiliano na automation, na kuweka taarifa za biashara kwenye mifumo inayoeleweka. Ni eneo gani ungependa kuboresha kwanza?', en: 'Nexora helps businesses build websites, improve customer acquisition, automate communication and operations, and organise business information. Which area would you like to improve first?', buttons: 'services' },
  service_recommendation: { sw: 'Kwa maelezo uliyotoa, huduma inayoweza kufaa ni {serviceName}.\nSababu: {reason}\nTaarifa inayofuata inayohitajika: {nextInput}\nScope, bei na muda vitathibitishwa baada ya mapitio.', en: 'Based on the information provided, {serviceName} may be suitable.\nReason: {reason}\nNext information required: {nextInput}\nScope, pricing and timing will be confirmed after review.', buttons: 'quote' },
  pricing_inquiry: { sw: 'Kwa huduma ya {serviceName}, bei iliyopo kwenye orodha iliyoidhinishwa ni {price}.\n{priceNote}\nIkiwa mahitaji yako ni maalum, timu itathibitisha quotation kabla ya ahadi yoyote.', en: 'For {serviceName}, the approved catalogue price is {price}.\n{priceNote}\nIf your requirements are customised, the team will verify a quotation before making any commitment.', requiresOwnerApproval: true },
  proposal_delivery: { sw: 'Hii ni rasimu ya pendekezo la {serviceName} kwa {customerName}.\nMuhtasari: {summary}\nRasimu hii inahitaji mapitio na idhini ya mmiliki kabla ya kutumwa kama pendekezo rasmi.', en: 'This is a draft proposal for {serviceName} for {customerName}.\nSummary: {summary}\nThis draft requires owner review and approval before it is sent as a formal proposal.', requiresOwnerApproval: true },
  quotation_request: { sw: 'Tumepokea ombi lako la quotation ya {serviceName}. Ili kuandaa makadirio sahihi, taarifa inayofuata tunayohitaji ni: {nextInput}. Bei ya mwisho itathibitishwa na timu.', en: 'We have received your quotation request for {serviceName}. To prepare an accurate estimate, the next information required is: {nextInput}. The final price will be confirmed by the team.', requiresOwnerApproval: true },
  order_confirmation: { sw: 'Oda {orderId} imethibitishwa.\nHuduma: {serviceName}\nHatua inayofuata: {nextStep}', en: 'Order {orderId} has been confirmed.\nService: {serviceName}\nNext step: {nextStep}', requiresOwnerApproval: true, requiresVerifiedEvent: true },
  deposit_confirmation: { sw: 'Tumethibitisha kupokea amana ya oda {orderId}.\nKiasi: {amount}\nHatua inayofuata: {nextStep}', en: 'We have verified the deposit for order {orderId}.\nAmount: {amount}\nNext step: {nextStep}', requiresOwnerApproval: true, requiresVerifiedEvent: true },
  project_progress: { sw: 'Taarifa ya mradi {orderId}:\nHali iliyothibitishwa: {status}\nMaendeleo: {progress}\nHatua inayofuata: {nextStep}', en: 'Project update for {orderId}:\nVerified status: {status}\nProgress: {progress}\nNext step: {nextStep}', requiresVerifiedEvent: true },
  delivery_notification: { sw: 'Kazi ya {serviceName} kwa oda {orderId} imefikia hatua ya kukabidhiwa kwa ukaguzi.\nKiungo au maelekezo: {deliveryLink}\nTafadhali pitia matokeo na ututumie maoni yako.', en: 'The {serviceName} work for order {orderId} is ready for review.\nLink or instructions: {deliveryLink}\nPlease review the result and send us your feedback.', requiresOwnerApproval: true, requiresVerifiedEvent: true },
  revision_request: { sw: 'Tumepokea ombi lako la marekebisho kwa oda {orderId}.\nMarekebisho yaliyoombwa: {revisionDetails}\nTimu itathibitisha kama ombi lipo ndani ya marekebisho yaliyokubaliwa.', en: 'We have received your revision request for order {orderId}.\nRequested changes: {revisionDetails}\nThe team will verify whether the request is within the agreed revision scope.', requiresOwnerApproval: true, requiresVerifiedEvent: true },
  customer_support: { sw: 'Tumepokea ujumbe wako, {customerName}. Tutatumia taarifa zilizothibitishwa kujibu swali lako. Ikiwa suala linahitaji mapitio ya timu, litapelekwa kwa mhusika.', en: 'We have received your message, {customerName}. We will use verified information to answer your question. If the issue requires team review, it will be routed to the appropriate person.' },
  complaint_acknowledgement: { sw: 'Tumepokea malalamiko yako kuhusu {subject}. Taarifa zimepelekwa kwa mapitio ya timu. Hatua au suluhisho lolote litathibitishwa baada ya uchunguzi.', en: 'We have received your complaint about {subject}. The details have been submitted for team review. Any action or resolution will be confirmed after investigation.', requiresOwnerApproval: true },
  refund_inquiry: { sw: 'Tumepokea swali lako kuhusu kurejeshewa fedha kwa oda {orderId}. Sera na taarifa za malipo zitapitiwa na mmiliki kabla ya jibu rasmi.', en: 'We have received your refund enquiry for order {orderId}. The policy and payment records will be reviewed by the owner before an official response.', requiresOwnerApproval: true },
  follow_up: { sw: 'Ninafuatilia ombi lako kuhusu {serviceName}. Je, bado ungependa kuendelea na hatua inayofuata?', en: 'I am following up on your enquiry about {serviceName}. Would you still like to proceed to the next step?' },
  lead_qualification: { sw: 'Ili nikuelekeze vizuri kuhusu {serviceName}, naomba taarifa moja ya kwanza: {nextQuestion}.', en: 'To guide you correctly about {serviceName}, please provide one initial detail: {nextQuestion}.' },
  appointment_booking: { sw: 'Tumepokea ombi lako la miadi.\nTarehe uliyoomba: {appointmentDate}\nMuda uliopendekezwa: {appointmentTime}\nUthibitisho wa mwisho utatumwa baada ya kuangalia upatikanaji.', en: 'We have received your appointment request.\nRequested date: {appointmentDate}\nPreferred time: {appointmentTime}\nFinal confirmation will be sent after availability is checked.', requiresVerifiedEvent: true },
  human_escalation: { sw: 'Ombi lako limefikishwa kwa timu ya Nexora kwa mapitio. Hatua inayofuata itathibitishwa na mhusika; sitabuni hali ya ombi lako.', en: 'Your request has been escalated to the Nexora team for review. The next step will be confirmed by a team member; I will not invent a status.' },
  payment_reminder: { sw: 'Kumbusho la malipo ya oda {orderId}.\nKiasi kilichobaki: {amount}\nTarehe ya mwisho iliyoidhinishwa: {paymentDue}\nTafadhali wasiliana nasi ikiwa tayari umelipa.', en: 'Payment reminder for order {orderId}.\nOutstanding amount: {amount}\nApproved due date: {paymentDue}\nPlease contact us if you have already paid.', requiresOwnerApproval: true, requiresVerifiedEvent: true },
  satisfaction_survey: { sw: 'Huduma ya oda {orderId} imekamilika kwa mujibu wa rekodi zetu. Tafadhali tupe tathmini yako: {surveyLink}.', en: 'Order {orderId} is marked complete in our records. Please share your satisfaction rating: {surveyLink}.', requiresVerifiedEvent: true },
  feedback_request: { sw: 'Asante kwa kutumia Nexora. Tungependa kujua maoni yako kuhusu {serviceName}: ni jambo gani lilikwenda vizuri, na ni lipi tunapaswa kuboresha?', en: 'Thank you for working with Nexora. We would appreciate your feedback about {serviceName}: what worked well, and what should we improve?', requiresVerifiedEvent: true },
  thank_you: { sw: 'Asante {customerName} kwa kuwasiliana na Nexora Intelligence. Tunathamini muda wako na tutakupa taarifa sahihi kulingana na hatua iliyothibitishwa.', en: 'Thank you, {customerName}, for contacting Nexora Intelligence. We value your time and will provide accurate information based on verified progress.' },
});

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}
function fill(template, variables, escapeValues) {
  return String(template).replace(/\{([A-Za-z0-9_]+)\}/g, (_match, key) => {
    const value = variables?.[key];
    if (value === undefined || value === null || String(value).trim() === '') return '—';
    return escapeValues ? escapeHtml(value) : String(value);
  });
}
function buttonsFor(kind, language) {
  const sw = language === 'sw';
  if (kind === 'main') return [
    [{ text: sw ? 'Chunguza Huduma' : 'Explore Services', callback_data: 'nexora:services' }],
    [
      { text: sw ? 'Ushauri wa Biashara' : 'Business Consultation', callback_data: 'nexora:consultation' },
      { text: sw ? 'Omba Quotation' : 'Request a Quote', callback_data: 'nexora:quote' },
    ],
    [{ text: sw ? 'Wasiliana na Support' : 'Talk to Support', callback_data: 'nexora:support' }],
    [{ text: sw ? 'English' : 'Kiswahili', callback_data: sw ? 'nexora:lang:en' : 'nexora:lang:sw' }],
  ];
  if (kind === 'returning') return [
    [{ text: sw ? 'Angalia Hatua' : 'View Progress', callback_data: 'nexora:status' }],
    [{ text: sw ? 'Chunguza Huduma' : 'Explore Services', callback_data: 'nexora:services' }, { text: 'Support', callback_data: 'nexora:support' }],
  ];
  if (kind === 'services') return [
    [{ text: sw ? 'Omba Quotation' : 'Request a Quote', callback_data: 'nexora:quote' }],
    [{ text: sw ? 'Ushauri wa Biashara' : 'Business Consultation', callback_data: 'nexora:consultation' }],
  ];
  if (kind === 'quote') return [
    [{ text: sw ? 'Omba Quotation' : 'Request a Quote', callback_data: 'nexora:quote' }],
    [{ text: sw ? 'Wasiliana na Support' : 'Talk to Support', callback_data: 'nexora:support' }],
  ];
  return null;
}

export const TELEGRAM_TEMPLATE_NAMES = Object.freeze(Object.keys(TEMPLATES));
export function getTelegramTemplateMetadata(name) {
  const template = TEMPLATES[name];
  if (!template) return null;
  return {
    name,
    requiresOwnerApproval: Boolean(template.requiresOwnerApproval),
    requiresVerifiedEvent: Boolean(template.requiresVerifiedEvent),
    hasButtons: Boolean(template.buttons),
  };
}
export function assertTelegramTemplateSendable(template, approvals = {}) {
  if (template.requiresOwnerApproval && approvals.ownerApproved !== true) throw new Error('telegram_template_requires_owner_approval');
  if (template.requiresVerifiedEvent && approvals.verifiedEvent !== true) throw new Error('telegram_template_requires_verified_event');
  return true;
}
export function renderTelegramTemplate(name, language = 'sw', variables = {}) {
  const template = TEMPLATES[name];
  if (!template) throw new Error('unknown_telegram_template');
  const lang = language === 'en' ? 'en' : 'sw';
  const plainText = fill(template[lang], variables, false);
  const html = ['<b>NEXORA INTELLIGENCE</b>', '━━━━━━━━━━━━━━━━━━━━', fill(template[lang], variables, true)].join('\n');
  const keyboard = template.buttons ? buttonsFor(template.buttons, lang) : null;
  return {
    name, language: lang, parseMode: 'HTML', plainText, html,
    replyMarkup: keyboard ? { inline_keyboard: keyboard } : null,
    requiresOwnerApproval: Boolean(template.requiresOwnerApproval),
    requiresVerifiedEvent: Boolean(template.requiresVerifiedEvent),
  };
}
