# Tenant isolation model

## Request identity

Tenant identity is established only from a short-lived HMAC-signed token. Never trust `X-Tenant-Id`, query parameters, request JSON, or MCP tool arguments as tenant identity.

When `NEXORA_AGENT_SHARED_SECRET` is configured, HTTP Control and MCP requests must include:

```http
X-Nexora-Tenant-Token: v1.<base64url-claims>.<base64url-hmac>
```

Claims are JSON with:
- `iss`: `nexora-intelligence`
- `aud`: `ai-browser-agent-control`
- `typ`: `tenant`
- `tenantId`: 1–64 characters matching `[A-Za-z0-9][A-Za-z0-9._-]*`
- `sub`: trusted operator identifier
- `iat`: issued-at Unix seconds
- `exp`: expiry Unix seconds, no more than 600 seconds after issue
- `jti`: unique token identifier

The signature is HMAC-SHA256 over the base64url-encoded claims using the shared secret. The default token lifetime from `signTenantToken` is 300 seconds. The secret must be at least 32 characters and must be held only by trusted server processes.

The trusted Nexora server can mint a token using the same algorithm as `control/tenant-auth.js`:

```js
import crypto from 'node:crypto';

export function createAgentTenantToken({ tenantId, operatorId }, secret) {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: 'nexora-intelligence',
    aud: 'ai-browser-agent-control',
    typ: 'tenant',
    tenantId,
    sub: operatorId || tenantId,
    iat: now,
    exp: now + 300,
    jti: crypto.randomUUID(),
  };
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `v1.${body}.${signature}`;
}
```

Send the resulting token in the `X-Nexora-Tenant-Token` header alongside the normal Control bearer token. Never send the shared secret to a browser, customer, or tool argument.

If `NEXORA_AGENT_SHARED_SECRET` is absent, the agent remains in the legacy single-tenant partition and ignores unsigned tenant headers. This compatibility mode is not multi-tenant mode.

## Database partitions

- The configured `DATABASE_PATH` file remains the `legacy` partition so existing data is not moved or deleted.
- A verified non-legacy tenant gets its own SQLite database at `<database-directory>/tenants/<tenant-id>/<database-filename>`.
- All repositories use `getDb()`, which selects the database from the current AsyncLocalStorage tenant context.
- The legacy database contains `tenant_registry`, which stores tenant identifiers and timestamps only. The scheduler uses it to discover partitions.
- Tenant database schema and backward-compatible migrations are applied on first access.
- `closeDb()` closes every tenant connection.

Existing rows in the configured database are not automatically split or reassigned. If that database already contains mixed-tenant data, an explicit ownership map and separately reviewed migration are required.

## Browser and generated files

- The legacy browser profile keeps its original directory.
- Non-legacy browser profiles use tenant-specific directories.
- Generated website samples use `<WEBSITE_SAMPLES_DIR>/tenants/<tenant-id>/`; legacy samples keep their existing path.
- Dashboard API and website-preview routes require Basic Auth and a valid `DASHBOARD_TENANT_ID` when tenant mode is enabled.

## Background jobs and webhooks

The scheduler discovers registered tenant partitions and runs due tasks inside the matching tenant context.

Payment callbacks and inbound/outbound email webhooks that do not yet have provider-account-to-tenant routing remain legacy-only. Background pollers without a tenant context also remain on the legacy partition. Do not use these channels for non-legacy tenants until provider signatures and tenant routing are implemented.

## Operational requirements before production activation

- Configure the shared secret on trusted server environments only.
- Configure dashboard Basic Auth and `DASHBOARD_TENANT_ID` if dashboard APIs are enabled in tenant mode.
- Implement provider-specific webhook routing before tenant-specific payments or email callbacks are enabled.
- Define per-tenant backup, restore, retention, disk monitoring, and connection lifecycle.
- Review and map any historical mixed-tenant data before migration.
- Keep Production deployment and database migration separate from this Preview/CI work.
