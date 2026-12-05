import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('node-fetch', () => ({ default: vi.fn() }));
vi.mock('nodemailer', () => ({ default: { createTransport: vi.fn() } }));
vi.mock('../../integrations/gmail-outbound.js', () => ({
  gmailOutboundConfigured: vi.fn(() => false),
  sendGmailMessage: vi.fn(async () => ({ provider: 'gmail', providerMessageId: 'gmail-test-id' })),
}));
vi.mock('../../database/index.js', () => ({
notifications: { record: vi.fn() },
}));

import fetch from 'node-fetch';

describe('notifications', () => {
beforeEach(() => {
vi.clearAllMocks();
delete process.env.NOTIFY_WEBHOOK_URL;
delete process.env.NOTIFY_EMAIL_TO;
});

it('falls back to console logging when no channel is configured', async () => {
vi.resetModules();

const { notify } = await import('../../notifications/index.js');

const result = await notify({
  level: 'info',
  subject: 'test',
  body: 'hello',
});

expect(result.sent).toBe(false);
expect(fetch).not.toHaveBeenCalled();

});

it('posts to the webhook when NOTIFY_WEBHOOK_URL is set', async () => {
process.env.NOTIFY_WEBHOOK_URL = 'https://hooks.example.com/xyz';
fetch.mockResolvedValue({ ok: true, status: 200 });

vi.resetModules();

const { notify } = await import('../../notifications/index.js');

const result = await notify({
  level: 'error',
  subject: 'task failed',
  body: 'details',
});

expect(fetch).toHaveBeenCalledWith(
  'https://hooks.example.com/xyz',
  expect.objectContaining({ method: 'POST' }),
);

expect(result.sent).toBe(true);

});

it('uses the connected Gmail adapter for notifications when SMTP is not configured', async () => {
  process.env.NOTIFY_EMAIL_TO = 'internal@example.test';
  delete process.env.SMTP_HOST;
  vi.resetModules();
  const gmail = await import('../../integrations/gmail-outbound.js');
  gmail.gmailOutboundConfigured.mockReturnValue(true);
  const { notify } = await import('../../notifications/index.js');
  const result = await notify({ level: 'info', subject: 'preview-only', body: 'synthetic internal notification' });
  expect(result.sent).toBe(true);
  expect(gmail.sendGmailMessage).toHaveBeenCalledWith(expect.objectContaining({ to: 'internal@example.test', subject: '[agent:info] preview-only', text: 'synthetic internal notification' }));
  gmail.gmailOutboundConfigured.mockReturnValue(false);
});

it('does not throw when the webhook request fails', async () => {
process.env.NOTIFY_WEBHOOK_URL = 'https://hooks.example.com/xyz';
fetch.mockResolvedValue({ ok: false, status: 500 });

vi.resetModules();

const { notify } = await import('../../notifications/index.js');

await expect(
  notify({ subject: 'x', body: 'y' }),
).resolves.toBeDefined();

});
});
