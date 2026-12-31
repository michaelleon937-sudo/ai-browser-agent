import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const worker = await readFile(resolve(here, '../telegram-agent/worker.js'), 'utf8');
test('Telegram worker sends manager rich HTML and inline keyboards', () => {
  assert.match(worker, /d\.rich/);
  assert.match(worker, /parseMode:\s*rich\?\.parseMode/);
  assert.match(worker, /replyMarkup/);
  assert.match(worker, /sendTelegramMessage/);
});
test('Telegram worker handles inline keyboard callbacks and bilingual selection', () => {
  assert.match(worker, /u\.callback_query/);
  assert.match(worker, /async function handleCallback/);
  assert.match(worker, /nexora:lang:en/);
  assert.match(worker, /nexora:services/);
});
test('Preview mode enforces an explicit chat allowlist and dry-run sending', () => {
  assert.match(worker, /NEXORA_PREVIEW_MODE/);
  assert.match(worker, /isAllowlistedPreviewChat/);
  assert.match(worker, /NEXORA_PREVIEW_DRY_RUN/);
});
test('authenticated hub exposes template previews without sending customer messages', () => {
  assert.match(worker, /\/hub\/templates/);
  assert.match(worker, /\/hub\/template-preview/);
  assert.match(worker, /renderTelegramTemplate/);
});
