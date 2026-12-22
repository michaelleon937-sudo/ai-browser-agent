import { afterEach, describe, expect, it, vi } from 'vitest';
import { dashboardTenantMiddleware } from '../../monitoring/dashboard.js';
import { currentTenantId } from '../../browser/tenant-context.js';
import { config } from '../../config/index.js';

afterEach(() => {
  config.dashboard.user = '';
  config.dashboard.pass = '';
  delete process.env.NEXORA_AGENT_SHARED_SECRET;
  delete process.env.DASHBOARD_TENANT_ID;
});

describe('dashboard tenant context', () => {
  it('keeps legacy single-tenant behaviour when signed tenant auth is disabled', () => {
    const next = vi.fn();
    dashboardTenantMiddleware({}, { status: vi.fn(), json: vi.fn() }, next);
    expect(next).toHaveBeenCalledOnce();
    expect(currentTenantId()).toBeUndefined();
  });

  it('binds dashboard API requests to the configured tenant in multi-tenant mode', () => {
    process.env.NEXORA_AGENT_SHARED_SECRET = 'test-shared-secret-value-with-more-than-32-bytes';
    process.env.DASHBOARD_TENANT_ID = 'tenant-a';
    config.dashboard.user = 'dashboard-user';
    config.dashboard.pass = 'dashboard-pass';
    let observedTenant;
    const next = vi.fn(() => { observedTenant = currentTenantId(); });
    dashboardTenantMiddleware({}, { status: vi.fn(), json: vi.fn() }, next);
    expect(next).toHaveBeenCalledOnce();
    expect(observedTenant).toBe('tenant-a');
  });

  it('fails closed when tenant mode is enabled but dashboard Basic Auth is absent', () => {
    process.env.NEXORA_AGENT_SHARED_SECRET = 'test-shared-secret-value-with-more-than-32-bytes';
    process.env.DASHBOARD_TENANT_ID = 'tenant-a';
    const response = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    const next = vi.fn();
    dashboardTenantMiddleware({}, response, next);
    expect(response.status).toHaveBeenCalledWith(503);
    expect(next).not.toHaveBeenCalled();
  });

  it('fails closed if multi-tenant mode has no valid dashboard tenant configured', () => {
    process.env.NEXORA_AGENT_SHARED_SECRET = 'test-shared-secret-value-with-more-than-32-bytes';
    process.env.DASHBOARD_TENANT_ID = '../other-tenant';
    const response = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    const next = vi.fn();
    dashboardTenantMiddleware({}, response, next);
    expect(response.status).toHaveBeenCalledWith(503);
    expect(response.json).toHaveBeenCalledWith(expect.objectContaining({ ok: false }));
    expect(next).not.toHaveBeenCalled();
  });
});
