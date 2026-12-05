// integrations/gmail-outbound.js
// Gmail delivery through the existing Composio connection. This adapter is
// called only by the existing human-approved outreach delivery path.
import { executeComposioOperation } from './composio-runtime.js';

export function gmailOutboundConfigured() {
  return Boolean(process.env.COMPOSIO_API_KEY && process.env.COMPOSIO_USER_ID && process.env.COMPOSIO_GMAIL_ACCOUNT_ID);
}

export async function sendGmailMessage({ to, subject, text, html, from } = {}) {
  if (!gmailOutboundConfigured()) {
    const err = new Error('Gmail via Composio is not configured');
    err.status = 503; err.code = 'COMPOSIO_NOT_CONFIGURED'; throw err;
  }
  if (typeof to !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to.trim()) || typeof subject !== 'string' || !subject.trim() || !(typeof text === 'string' && text.trim() || typeof html === 'string' && html.trim())) {
    const err = new Error('A valid recipient, subject, and non-empty text or HTML body are required');
    err.status = 400; err.code = 'GMAIL_INVALID_MESSAGE'; throw err;
  }
  const args = { recipient_email: to.trim(), subject: subject.trim(), body: typeof html === 'string' && html.trim() ? html : text, is_html: Boolean(typeof html === 'string' && html.trim()), include_signature: false };
  const sender = String(from || process.env.COMPOSIO_GMAIL_FROM_EMAIL || '').trim();
  if (sender) args.from_email = sender;
  const result = await executeComposioOperation({ provider: 'gmail', operation: 'send_email', args });
  const data = result?.data?.data || result?.data || {};
  const providerMessageId = data.id || data.messageId || data.message?.id || null;
  return { provider: 'gmail', providerMessageId: providerMessageId ? String(providerMessageId) : null, accepted: true, response: data, logId: result.logId || null };
}
