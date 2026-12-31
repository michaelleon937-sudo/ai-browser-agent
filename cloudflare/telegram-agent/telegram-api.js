export function buildTelegramMessagePayload({ chatId, text, parseMode, replyMarkup } = {}) {
  if (chatId === undefined || chatId === null || String(chatId).trim() === '') throw new Error('telegram_chat_id_required');
  const message = String(text ?? '');
  if (!message.trim()) throw new Error('telegram_text_required');
  if (message.length > 4096) throw new Error('telegram_message_too_long');
  const payload = { chat_id: chatId, text: message };
  if (parseMode) payload.parse_mode = parseMode;
  if (replyMarkup) payload.reply_markup = replyMarkup;
  return payload;
}
export async function sendTelegramMessage({ token, chatId, text, parseMode, replyMarkup, fetchImpl = globalThis.fetch, dryRun = false } = {}) {
  const payload = buildTelegramMessagePayload({ chatId, text, parseMode, replyMarkup });
  if (dryRun) return { ok: true, dryRun: true, payload };
  if (!token) throw new Error('telegram_bot_token_missing');
  if (typeof fetchImpl !== 'function') throw new Error('telegram_fetch_unavailable');
  const response = await fetchImpl('https://api.telegram.org/bot' + token + '/sendMessage', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.ok !== true) throw new Error('telegram_send_failed:' + response.status);
  return result;
}
export async function answerTelegramCallback({ token, callbackQueryId, text, showAlert = false, fetchImpl = globalThis.fetch, dryRun = false } = {}) {
  if (!callbackQueryId) throw new Error('telegram_callback_id_required');
  const payload = { callback_query_id: callbackQueryId };
  if (text) payload.text = String(text).slice(0, 180);
  if (showAlert) payload.show_alert = true;
  if (dryRun) return { ok: true, dryRun: true, payload };
  if (!token) throw new Error('telegram_bot_token_missing');
  if (typeof fetchImpl !== 'function') throw new Error('telegram_fetch_unavailable');
  const response = await fetchImpl('https://api.telegram.org/bot' + token + '/answerCallbackQuery', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.ok !== true) throw new Error('telegram_callback_failed:' + response.status);
  return result;
}
