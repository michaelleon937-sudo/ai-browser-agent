import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { test } from "node:test";

const source = readFileSync(new URL("../worker.js", import.meta.url), "utf8");
const start = source.indexOf("async function authenticateControlRequest(request, env, ctx) {");
const end = source.indexOf("\n__name(authenticateControlRequest", start);
assert.ok(start >= 0 && end > start, "control auth function must exist in the Worker entrypoint");
const functionSource = source.slice(start, end);
class ControlError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const constantTimeEqual = (left, right) => typeof left === "string" && typeof right === "string" && left.length === right.length && left === right;
const verifyTenantToken = async (token, secret) => {
  if (token === `signed:${secret}`) return { sub: "operator-1", tenantId: "tenant-1", capabilities: ["read"] };
  throw new ControlError(401, "tenant_token_invalid", "Invalid tenant token signature");
};
const consumeTenantTokenReplay = async () => {};
const authenticate = runInNewContext(`(${functionSource})`, { ControlError, constantTimeEqual, verifyTenantToken, consumeTenantTokenReplay });
const request = (authorization, tenantToken, operator = null) => ({ headers: { get: (name) => ({ authorization, "x-nexora-tenant-token": tenantToken, "x-operator-id": operator })[name] ?? null } });

test("existing Preview control credentials remain accepted", async () => {
  const env = { CONTROL_TOKEN: "legacy-control-token", NEXORA_AGENT_SHARED_SECRET: "a".repeat(48) };
  const claims = await authenticate(request("Bearer legacy-control-token", `signed:${env.NEXORA_AGENT_SHARED_SECRET}`), env, {});
  assert.equal(claims.tenantId, "tenant-1");
});

test("new PR131 Preview aliases are accepted without replacing legacy secrets", async () => {
  const env = { CONTROL_TOKEN: "legacy-control-token", NEXORA_AGENT_SHARED_SECRET: "a".repeat(48), PR131_CONTROL_TOKEN: "pr131-control-token", PR131_TENANT_SIGNING_SECRET: "b".repeat(48) };
  const claims = await authenticate(request("Bearer pr131-control-token", `signed:${env.PR131_TENANT_SIGNING_SECRET}`, "operator-1"), env, {});
  assert.equal(claims.tenantId, "tenant-1");
});

test("unknown control tokens are rejected", async () => {
  const env = { CONTROL_TOKEN: "legacy-control-token", NEXORA_AGENT_SHARED_SECRET: "a".repeat(48), PR131_CONTROL_TOKEN: "pr131-control-token", PR131_TENANT_SIGNING_SECRET: "b".repeat(48) };
  await assert.rejects(() => authenticate(request("Bearer wrong-token", `signed:${env.PR131_TENANT_SIGNING_SECRET}`), env, {}), (error) => error.status === 401 && error.code === "control_token_invalid");
});

test("missing control or signing credentials remain fail-closed", async () => {
  await assert.rejects(() => authenticate(request("Bearer any", "signed:any"), {}, {}), (error) => error.status === 503 && error.code === "control_not_configured");
});
