import { afterEach, describe, expect, it, vi } from 'vitest';
const originalEnv = { ...process.env };
afterEach(() => { process.env = { ...originalEnv }; vi.unstubAllGlobals(); vi.resetModules(); });
describe('Gmail outbound adapter', () => {
  it('fails closed until the Composio project, user, and Gmail account are configured', async () => {
    delete process.env.COMPOSIO_API_KEY; delete process.env.COMPOSIO_USER_ID; delete process.env.COMPOSIO_GMAIL_ACCOUNT_ID;
    const { gmailOutboundConfigured, sendGmailMessage } = await import('../../integrations/gmail-outbound.js');
    expect(gmailOutboundConfigured()).toBe(false);
    await expect(sendGmailMessage({ to: 'internal@example.test', subject: 'test', text: 'test' })).rejects.toMatchObject({ code: 'COMPOSIO_NOT_CONFIGURED', status: 503 });
  });
  it('uses the allowlisted Composio Gmail tool and returns the provider message ID', async () => {
    process.env.COMPOSIO_API_KEY = 'test-key'; process.env.COMPOSIO_USER_ID = 'test-user'; process.env.COMPOSIO_GMAIL_ACCOUNT_ID = 'gmail-test';
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ successful: true, data: { id: 'gmail-id-123' }, log_id: 'log-123' }), { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    const { gmailOutboundConfigured, sendGmailMessage } = await import('../../integrations/gmail-outbound.js');
    expect(gmailOutboundConfigured()).toBe(true);
    const result = await sendGmailMessage({ to: 'internal@example.test', subject: 'Preview test', text: 'Synthetic only' });
    expect(result.provider).toBe('gmail'); expect(result.providerMessageId).toBe('gmail-id-123'); expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0]; expect(url).toContain('/api/v3.1/tools/execute/GMAIL_SEND_EMAIL');
    const payload = JSON.parse(options.body); expect(payload.connected_account_id).toBe('gmail-test'); expect(payload.arguments.recipient_email).toBe('internal@example.test'); expect(payload.arguments.include_signature).toBe(false);
  });
  it('rejects invalid messages before contacting the provider', async () => {
    process.env.COMPOSIO_API_KEY = 'test-key'; process.env.COMPOSIO_USER_ID = 'test-user'; process.env.COMPOSIO_GMAIL_ACCOUNT_ID = 'gmail-test';
    const fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock);
    const { sendGmailMessage } = await import('../../integrations/gmail-outbound.js');
    await expect(sendGmailMessage({ to: 'bad', subject: '', text: '' })).rejects.toMatchObject({ code: 'GMAIL_INVALID_MESSAGE', status: 400 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
