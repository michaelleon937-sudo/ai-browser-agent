import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const rootPreviewConfig = readFileSync(new URL("../../wrangler.preview.toml", import.meta.url), "utf8");
const cloudflarePreviewConfig = readFileSync(new URL("../../cloudflare/wrangler.preview.toml", import.meta.url), "utf8");
const previewConfigs = [rootPreviewConfig, cloudflarePreviewConfig];

test("all Preview Wrangler configs retain ReplayGuard's provisioned SQLite storage class", () => {
  for (const config of previewConfigs) {
    assert.match(config, /new_sqlite_classes\s*=\s*\[\s*"ReplayGuard"\s*\]/);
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
