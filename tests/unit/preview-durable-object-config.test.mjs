import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const rootPreviewConfig = readFileSync(new URL("../../wrangler.preview.toml", import.meta.url), "utf8");
const cloudflarePreviewConfig = readFileSync(new URL("../../cloudflare/wrangler.preview.toml", import.meta.url), "utf8");
const previewConfigs = [rootPreviewConfig, cloudflarePreviewConfig];

test("all Preview Wrangler configs bind the existing ReplayGuard namespace without a new class migration", () => {
  for (const config of previewConfigs) {
    assert.match(config, /name\s*=\s*"REPLAY_GUARD"/);\n    assert.match(config, /class_name\s*=\s*"ReplayGuard"/);
    assert.match(config, /\[\[migrations\]\][\s\S]*?tag\s*=\s*"v1"[\s\S]*?new_sqlite_classes\s*=\s*\[\s*"ReplayGuard"\s*\]/);
    assert.doesNotMatch(config, /new_classes\s*=\s*\[\s*"ReplayGuard"\s*\]/);
    assert.match(config, /name\s*=\s*"REPLAY_GUARD"[\s\S]*?class_name\s*=\s*"ReplayGuard"/);
  }
});

test("all Preview email delivery stays disabled and outbound test mode stays enabled", () => {
  for (const config of previewConfigs) {
    assert.match(config, /CLOUDMAILIN_OUTBOUND_TEST_MODE\s*=\s*"true"/);
    assert.match(config, /EMAIL_AUTOREPLY_ENABLED\s*=\s*"false"/);
    assert.match(config, /EMAIL_NOTIFICATIONS_ENABLED\s*=\s*"false"/);
  }
});
