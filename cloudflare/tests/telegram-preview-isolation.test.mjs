import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source = readFileSync(new URL("../telegram-agent/worker.js", import.meta.url), "utf8");
test("Telegram defaults to Preview allowlisting", () => {
  assert.ok(source.includes('if (env.NEXORA_PREVIEW_MODE === "false") return true;'));
});
test("outbound requires all three explicit release flags", () => {
  assert.match(source, /NEXORA_PREVIEW_MODE === "false"[\s\S]*NEXORA_PREVIEW_DRY_RUN === "false"[\s\S]*NEXORA_OUTBOUND_ENABLED === "true"/);
});
test("Telegram send and callback paths default to dry-run", () => {
  assert.ok(source.includes("const dryRun = !outboundEnabled(env);"));
  assert.ok(source.includes("dryRun: !outboundEnabled(env),"));
});
test("draft approval cannot mark a draft sent while Preview gates are closed", () => {
  const gate = source.indexOf('if (action === "tuma" && !outboundEnabled(env))');
  const claim = source.indexOf('const claim = await run(env, "UPDATE drafts SET status=?');
  assert.ok(gate >= 0 && claim > gate);
});
test("manual owner replies are blocked while outbound is disabled", () => {
  assert.ok(source.includes('if (!outboundEnabled(env)) return tg(env, chat, "Preview mode: jibu limezuiwa na halijatumwa.");'));
});
