import { afterEach, describe, expect, it } from 'vitest';
import { withTenant } from '../../browser/tenant-context.js';
import { resolveWebhookTenantScope } from '../../integrations/webhook-tenant-context.js';

const original = process.env.TENANT_WEBHOOK_ROUTING_REQUIRED;
afterEach(() => {
  if (original === undefined) delete process.env.TENANT_WEBHOOK_ROUTING_REQUIRED;
  else process.env.TENANT_WEBHOOK_ROUTING_REQUIRED = original;
});

describe('provider webhook tenant binding', () => {
  it('keeps unbound callbacks explicitly in the legacy partition by default', () => {
    delete process.env.TENANT_WEBHOOK_ROUTING_REQUIRED;
    expect(resolveWebhookTenantScope('CloudMailin')).toEqual({
      ok: true, tenantId: 'legacy', bindingState: 'LEGACY_ONLY',
    });
  });

  it('fails closed in strict multi-tenant mode when no trusted context exists', () => {
    process.env.TENANT_WEBHOOK_ROUTING_REQUIRED = 'true';
    expect(resolveWebhookTenantScope('M-Pesa')).toMatchObject({
      ok: false, status: 503, tenantId: null, bindingState: 'UNBOUND',
    });
    expect(resolveWebhookTenantScope('M-Pesa').reason).toContain('provider-account-to-tenant routing');
  });

  it('uses only the tenant established by trusted async server context', async () => {
    process.env.TENANT_WEBHOOK_ROUTING_REQUIRED = 'true';
    await withTenant('tenant-a', async () => {
      expect(resolveWebhookTenantScope('Stripe')).toEqual({
        ok: true, tenantId: 'tenant-a', bindingState: 'TENANT_CONTEXT',
      });
    });
  });

  it('does not treat legacy context as a verified tenant binding', async () => {
    process.env.TENANT_WEBHOOK_ROUTING_REQUIRED = 'true';
    await withTenant('legacy', async () => {
      expect(resolveWebhookTenantScope('CloudMailin').ok).toBe(false);
    });
  });
});
