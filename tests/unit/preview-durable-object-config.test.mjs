import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const rootPreviewConfig = readFileSync(new URL("../../wrangler.preview.toml", import.meta.url), "utf8");
const cloudflarePreviewConfig = readFileSync(new URL("../../cloudflare/wrangler.preview.toml", import.meta.url), "utf8");
const previewConfigs = [rootPreviewConfig, cloudflarePreviewConfig];

test("all Preview Wrangler configs declare the existing SQLite ReplayGuard namespace through exports", () => {
  for (const config of previewConfigs) {
    assert.match(config, /name\s*=\s*"REPLAY_GUARD"/);
    assert.match(config, /class_name\s*=\s*"ReplayGuard"/);
    assert.match(config, /\[exports\.ReplayGuard\][\s\S]*?type\s*=\s*"durable-object"[\s\S]*?storage\s*=\s*"sqlite"/);
    assert.doesNotMatch(config, /\[\[migrations\]\]/);
    assert.doesNotMatch(config, /new_(?:sqlite_)?classes\s*=/);
  }
});

test("all Preview email delivery stays disabled and outbound test mode stays enabled", () => {
  for (const config of previewConfigs) {
    assert.match(config, /CLOUDMAILIN_OUTBOUND_TEST_MODE\s*=\s*"true"/);
    assert.match(config, /EMAIL_AUTOREPLY_ENABLED\s*=\s*"false"/);
    assert.match(config, /EMAIL_NOTIFICATIONS_ENABLED\s*=\s*"false"/);
  }
});
