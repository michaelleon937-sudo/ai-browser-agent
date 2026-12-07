// browser/tenant-context.js
// Tenant identity for browser work.
//
// The browser layer used to keep one module-level Playwright context for the
// whole process, so every task shared cookies, localStorage and login state.
// That is a cross-tenant data leak in any multi-tenant deployment.
//
// Tenant identity is carried on AsyncLocalStorage rather than threaded through
// every function signature: the browser API is called from tool handlers,
// schedulers and the orchestrator, and adding a parameter to all of them would
// be a large, error-prone change. AsyncLocalStorage follows the async call
// chain automatically, so `withTenant(tenantId, () => ...)` is enough.
//
// There is deliberately no fallback to a shared context. A call made outside
// any tenant scope is refused, because silently reusing another tenant's
// browser is exactly the bug this module exists to prevent.

import { AsyncLocalStorage } from 'node:async_hooks';

const storage = new AsyncLocalStorage();

// The scope used when isolation is disabled for a single-tenant install.
export const DEFAULT_TENANT = '__default__';

const TENANT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

/**
 * Validate a tenant id before it is used in a filesystem path.
 * Tenant ids reach disk (per-tenant profile directories), so traversal
 * sequences and separators must be rejected rather than sanitised.
 */
export function isValidTenantId(value) {
  return typeof value === 'string' && TENANT_ID_PATTERN.test(value);
}

export class TenantScopeError extends Error {
  constructor(message) {
    super(message);
    this.name = 'TenantScopeError';
    this.status = 403;
  }
}

/**
 * Current tenant id, or undefined when outside any tenant scope.
 */
export function currentTenantId() {
  return storage.getStore()?.tenantId;
}

/**
 * Current tenant id, throwing when unset. Used by code paths that must never
 * operate without tenant attribution.
 */
export function requireTenantId() {
  const tenantId = currentTenantId();
  if (!tenantId) {
    throw new TenantScopeError(
      'No tenant in scope. Wrap browser work in withTenant(tenantId, fn) so ' +
        'sessions cannot be shared between tenants.',
    );
  }
  return tenantId;
}

/**
 * Run fn with tenantId bound to the async context.
 * Rejects invalid ids so a caller cannot smuggle a path into the profile dir.
 */
export function withTenant(tenantId, fn) {
  if (!isValidTenantId(tenantId)) {
    throw new TenantScopeError(`Invalid tenant id: ${JSON.stringify(tenantId)}`);
  }
  if (typeof fn !== 'function') {
    throw new TypeError('withTenant(tenantId, fn) requires a function');
  }
  return storage.run({ tenantId }, fn);
}

/**
 * Bind the tenant for the remainder of the current async context. Useful in
 * request middleware, where there is no single callback to wrap.
 */
export function enterTenant(tenantId) {
  if (!isValidTenantId(tenantId)) {
    throw new TenantScopeError(`Invalid tenant id: ${JSON.stringify(tenantId)}`);
  }
  storage.enterWith({ tenantId });
}

/**
 * Derive a tenant id from an inbound request. Returns undefined when the
 * request carries no tenant header, so callers can decide to reject.
 */
export function tenantFromHeaders(headers = {}) {
  const raw =
    headers['x-tenant-id'] ??
    headers['x-nexora-tenant-id'] ??
    headers['X-Tenant-Id'] ??
    headers['X-Nexora-Tenant-Id'];
  if (raw == null) return undefined;
  const value = String(Array.isArray(raw) ? raw[0] : raw).trim();
  return isValidTenantId(value) ? value : undefined;
}

export const __testing = { storage };
