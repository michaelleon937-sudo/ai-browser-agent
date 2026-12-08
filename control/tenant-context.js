// Shared tenant identity context for control and persistence.
import { currentTenantId, withTenant } from '../browser/tenant-context.js';

export function getTenantId() {
  return currentTenantId();
}

export function getTenantContext() {
  const tenantId = currentTenantId();
  return tenantId ? { tenantId, operatorId: tenantId } : null;
}

export function runWithTenantContext(identity, fn) {
  if (!identity?.tenantId) {
    const error = new Error('Verified tenant identity is required');
    error.status = 401;
    throw error;
  }
  return withTenant(identity.tenantId, fn);
}
