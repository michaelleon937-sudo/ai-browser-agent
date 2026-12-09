import { describe, expect, it } from "vitest";
import { normalizeCloudMailinMessage, resolveCloudMailinTenantScope } from "../../cloudflare/email-runtime.js";

const validPayload = (envelope = {}) => ({
  envelope: {
    from: "Synthetic Customer <customer@example.invalid>",
    to: "Inbox@inbound.cloudmailin.net",
    ...envelope,
  },
  headers: {
    "message-id": "<synthetic-001@example.invalid>",
    subject: "Synthetic request",
  },
  plain: "This is synthetic test content only.",
});

describe("CloudMailin trusted tenant routing", () => {
  it("normalizes one recipient to lowercase for exact mapping", () => {
    const message = normalizeCloudMailinMessage(validPayload());
    expect(message.recipient).toBe("inbox@inbound.cloudmailin.net");
  });

  it("rejects multiple recipients rather than selecting the first tenant", () => {
    expect(() => normalizeCloudMailinMessage(validPayload({
      recipients: ["one@inbound.cloudmailin.net", "two@inbound.cloudmailin.net"],
    }))).toThrow(/exactly one recipient/);
  });

  it("maps only an exact authenticated recipient to a configured tenant", () => {
    const message = normalizeCloudMailinMessage(validPayload());
    const scope = resolveCloudMailinTenantScope(message, {
      TENANT_WEBHOOK_ROUTING_REQUIRED: "true",
      CLOUDMAILIN_TENANT_ROUTES: JSON.stringify({ "inbox@inbound.cloudmailin.net": "tenant-alpha" }),
    });
    expect(scope).toEqual({ ok: true, tenantId: "tenant-alpha", bindingState: "TENANT_MAPPED" });
  });

  it("ignores an attacker-supplied tenantId in the webhook payload", () => {
    const payload = validPayload();
    payload.tenantId = "attacker-tenant";
    const message = normalizeCloudMailinMessage(payload);
    const scope = resolveCloudMailinTenantScope(message, { TENANT_WEBHOOK_ROUTING_REQUIRED: "true" });
    expect(scope).toEqual({ ok: false, status: 503, bindingState: "UNBOUND" });
  });

  it("fails closed by default when no trusted route exists", () => {
    const message = normalizeCloudMailinMessage(validPayload());
    expect(resolveCloudMailinTenantScope(message, {})).toMatchObject({ ok: false, status: 503, bindingState: "UNBOUND" });
  });

  it("rejects legacy and invalid tenant IDs in the trusted route map", () => {
    const message = normalizeCloudMailinMessage(validPayload());
    const scope = resolveCloudMailinTenantScope(message, {
      CLOUDMAILIN_TENANT_ROUTES: JSON.stringify({ "inbox@inbound.cloudmailin.net": "legacy" }),
    });
    expect(scope.ok).toBe(false);
  });

  it("allows legacy-only routing only when an explicit opt-out is configured", () => {
    const message = normalizeCloudMailinMessage(validPayload());
    expect(resolveCloudMailinTenantScope(message, { TENANT_WEBHOOK_ROUTING_REQUIRED: "false" })).toEqual({
      ok: true, tenantId: "legacy", bindingState: "LEGACY_ONLY",
    });
  });
});
