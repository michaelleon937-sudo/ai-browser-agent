// Provider webhook tenant binding. Never derive tenant identity from callback payloads or unsigned headers.
import { currentTenantId, isValidTenantId } from '../browser/tenant-context.js';

const LEGACY_TENANT = 'legacy';

/**
 * Resolve only a tenant already established by trusted server-side middleware.
 * Without that context, callbacks are explicitly legacy-only unless strict
 * multi-tenant routing is enabled, in which case they fail closed.
 */
export function resolveWebhookTenantScope(provider = 'unknown') {
  const tenantId = currentTenantId();
  if (tenantId && isValidTenantId(tenantId) && tenantId !== LEGACY_TENANT) {
    return { ok: true, tenantId, bindingState: 'TENANT_CONTEXT' };
  }

  if (String(process.env.TENANT_WEBHOOK_ROUTING_REQUIRED || '').toLowerCase() === 'true') {
    return {
      ok: false,
      status: 503,
      tenantId: null,
      bindingState: 'UNBOUND',
      reason: `${provider} webhook blocked: verified provider-account-to-tenant routing is not configured`,
    };
  }

  return { ok: true, tenantId: LEGACY_TENANT, bindingState: 'LEGACY_ONLY' };
}
