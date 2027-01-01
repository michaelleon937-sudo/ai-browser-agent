import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source = readFileSync(new URL("../telegram-agent/worker.preview.js", import.meta.url), "utf8");
test("Telegram Preview defaults to allowlisted chats only", () => {
  assert.ok(source.includes('if (env.NEXORA_PREVIEW_MODE === "false") return true;'));
});
test("outbound requires all three explicit release flags", () => {
  assert.match(source, /NEXORA_PREVIEW_MODE === "false"[\s\S]*NEXORA_PREVIEW_DRY_RUN === "false"[\s\S]*NEXORA_OUTBOUND_ENABLED === "true"/);
});
test("Preview send path returns dry-run and never calls Telegram API", () => {
  assert.ok(source.includes('if (!outboundEnabled(env)) return { ok: true, dryRun: true, outboundStatus: "NOT_SENT" };'));
  assert.ok(source.includes('if (!outboundEnabled(env)) return tg(env, chat, "Preview mode: jibu limezuiwa na halijatumwa.");'));
});
test("draft approval cannot mark a draft sent while Preview gates are closed", () => {
  const gate = source.indexOf('if (action === "tuma" && !outboundEnabled(env))');
  const claim = source.indexOf('const claim = await run(env, "UPDATE drafts SET status=?');
  assert.ok(gate >= 0 && claim > gate);
});
test("Preview chat allowlist fails closed without an owner or explicit allowlist", () => {
  assert.ok(source.includes('const allowed = String(env.NEXORA_PREVIEW_ALLOWED_CHATS || "").split(",")'));
  assert.ok(source.includes('return Boolean(chatId && (String(chatId) === String(env.OWNER_CHAT_ID || "") || allowed.includes(String(chatId))));'));
});
