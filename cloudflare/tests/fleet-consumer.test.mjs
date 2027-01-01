import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source = readFileSync(new URL("../fleet-consumer/worker.js", import.meta.url), "utf8");
test("the full 90-agent registry is present and unique", () => {
  const match = source.match(/const AGENT_IDS = "([^"]+)"/);
  assert.ok(match);
  const ids = match[1].split(/\s+/);
  assert.equal(ids.length, 90);
  assert.equal(new Set(ids).size, 90);
});
test("30 continuous agents have explicit cron schedules", () => {
  const match = source.match(/const CONTINUOUS = \[([\s\S]*?)\]\.map/);
  assert.ok(match);
  const entries = [...match[1].matchAll(/\["([^"]+)","([^"]+)"\]/g)];
  assert.equal(entries.length, 30);
});
test("all continuous schedule minute slots align with the five-minute Cron trigger", () => {
  const match = source.match(/const CONTINUOUS = \[([\s\S]*?)\]\.map/);
  const entries = [...match[1].matchAll(/\["([^"]+)","([^"]+)"\]/g)];
  assert.ok(entries.every(x => x[2].split(/\s+/)[0].split(",").every(v => v === "*" || v.startsWith("*/") || Number(v) % 5 === 0)));
});
test("global search has GDELT, DuckDuckGo, Bing and Google fallbacks", () => {
  assert.ok(source.includes("GDELT Global News API"));
  assert.ok(source.includes("DuckDuckGo HTML Search"));
  assert.ok(source.includes("Bing Search RSS"));
  assert.ok(source.includes("Google News RSS"));
});
test("global query map includes buyer intent, procurement and service terms", () => {
  assert.ok(source.includes("request for proposal"));
  assert.ok(source.includes("website development"));
  assert.ok(source.includes("AI customer support"));
});
test("results require service fit and buying or growth intent", () => {
  assert.ok(source.includes("if(!serviceFit.length||(!intentSignals.length&&!businessSignals.length))return 0;"));
});
test("nine miracle layers are defined", () => {
  const match = source.match(/const layers=\[([\s\S]*?)\n  \];/);
  assert.ok(match);
  const ids = [...match[1].matchAll(/agentId:"([^"]+)"/g)].map(x => x[1]);
  assert.equal(ids.length, 9);
});
test("global research is throttled and provider rate limits back off", () => {
  assert.ok(source.includes('provider:last-scan'));
  assert.ok(source.includes('message.retry({delaySeconds:Math.max(1,Math.ceil(waitMs/1000))})'));
  assert.ok(source.includes('message.retry({delaySeconds:rateLimited?180:30})'));
});
test("outreach drafts remain approval-only and unsent", () => {
  assert.ok(source.includes('status:"PENDING_HUMAN_APPROVAL"'));
  assert.ok(source.includes('outboundStatus:"NOT_SENT"'));
  assert.ok(source.includes("recipient:null"));
  assert.ok(source.includes("approvalRequired:true"));
});
test("Cron records started before Queue sendBatch", () => {
  const start = source.indexOf("async scheduled");
  const started = source.indexOf('status:"started"', start);
  const send = source.indexOf("sendBatch", start);
  assert.ok(start >= 0 && started > start && send > started);
});
