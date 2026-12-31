import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTelegramMessagePayload, sendTelegramMessage, answerTelegramCallback } from '../telegram-agent/telegram-api.js';

test('rich Telegram payload includes HTML parse mode and inline keyboard', () => {
  const keyboard = { inline_keyboard: [[{ text: 'Explore Services', callback_data: 'nexora:services' }]] };
  const payload = buildTelegramMessagePayload({ chatId: '12345', text: '<b>NEXORA</b>', parseMode: 'HTML', replyMarkup: keyboard });
  assert.equal(payload.parse_mode, 'HTML');
  assert.deepEqual(payload.reply_markup, keyboard);
});
test('dry-run never calls the Telegram API', async () => {
  let called = false;
  const result = await sendTelegramMessage({ chatId: '12345', text: '<b>Preview</b>', parseMode: 'HTML', dryRun: true, fetchImpl: async () => { called = true; throw new Error('must not call'); } });
  assert.equal(called, false);
  assert.equal(result.dryRun, true);
  assert.equal(result.payload.parse_mode, 'HTML');
});
test('Telegram API failures are surfaced instead of silently reported as success', async () => {
  await assert.rejects(sendTelegramMessage({
    token: 'test-token', chatId: '12345', text: 'Hello',
    fetchImpl: async () => ({ ok: false, status: 429, json: async () => ({ ok: false }) }),
  }), /telegram_send_failed:429/);
});
test('callback acknowledgement supports a no-network dry run', async () => {
  const result = await answerTelegramCallback({ callbackQueryId: 'callback-1', text: 'Preview only', dryRun: true, fetchImpl: async () => { throw new Error('must not call'); } });
  assert.equal(result.dryRun, true);
  assert.equal(result.payload.callback_query_id, 'callback-1');
});
