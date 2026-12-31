import test from 'node:test';
import assert from 'node:assert/strict';
import { formatRichTelegramHtml, isAllowlistedPreviewChat } from '../telegram-comms.js';

test('rich formatter returns safe bilingual HTML with truthful status and callback buttons', () => {
  const sw = formatRichTelegramHtml('Habari <script>alert(1)</script>', { sensitive: false, language: 'sw' });
  assert.match(sw.html, /HALI:<\/b> JIBU TAYARI/);
  assert.match(sw.html, /&lt;script&gt;/);
  assert.doesNotMatch(sw.html, /<script>/);
  assert.equal(sw.inlineButtons[0][0].callback_data, 'nexora:status');
  const en = formatRichTelegramHtml('Ready', { sensitive: true, language: 'en' });
  assert.match(en.html, /STATUS:<\/b> OWNER REVIEW REQUIRED/);
});

test('preview chat allowlist rejects unlisted and wildcard identities', () => {
  const env = { NEXORA_PREVIEW_ALLOWED_CHATS: '123456, 789012', TELEGRAM_OWNER_CHAT_ID: '999999' };
  assert.equal(isAllowlistedPreviewChat('123456', env), true);
  assert.equal(isAllowlistedPreviewChat('999999', env), true);
  assert.equal(isAllowlistedPreviewChat('test-123456', env), false);
  assert.equal(isAllowlistedPreviewChat('unlisted', env), false);
  assert.equal(isAllowlistedPreviewChat('123456', {}), false);
});
