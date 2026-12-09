// browser/tenant-context.js
// Tenant + task identity carried through async browser work.

import { AsyncLocalStorage } from 'node:async_hooks';

const storage = new AsyncLocalStorage();

export const DEFAULT_TENANT = '__default__';
const TENANT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const TASK_ID_PATTERN = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}$/;

export class TenantScopeError extends Error {
  constructor(message) {
    super(message);
    this.name = 'TenantScopeError';
    this.status = 403;
  }
}

export class TaskScopeError extends Error {
  constructor(message) {
    super(message);
    this.name = 'TaskScopeError';
    this.status = 400;
  }
}

function currentStore() {
  const value = storage.getStore();
  if (typeof value === 'string') return { tenantId: value };
  return value || {};
}

export function isValidTenantId(value) {
  return typeof value === 'string' && TENANT_ID_PATTERN.test(value);
}

export function isValidTaskId(value) {
  return typeof value === 'string' && TASK_ID_PATTERN.test(value);
}

export function currentTenantId() {
  return currentStore().tenantId;
}

export function currentTaskId() {
  return currentStore().taskId;
}

export function requireTenantId() {
  const tenantId = currentTenantId();
  if (!tenantId) {
    throw new TenantScopeError(
      'No tenant in scope. Wrap browser work in withTenant(tenantId, fn) so sessions cannot be shared between tenants.',
    );
  }
  return tenantId;
}

export function requireTaskId() {
  const taskId = currentTaskId();
  if (!taskId) {
    throw new TaskScopeError(
      'No task in scope. Wrap agent execution in withTask(taskId, fn) so browser state cannot be shared between tasks.',
    );
  }
  return taskId;
}

export function withTenant(tenantId, fn) {
  if (!isValidTenantId(tenantId)) {
    throw new TenantScopeError('Invalid tenant id: ' + JSON.stringify(tenantId));
  }
  if (typeof fn !== 'function') {
    throw new TypeError('withTenant(tenantId, fn) requires a function');
  }
  // Switching tenants always clears the previous task binding.
  return storage.run({ tenantId, taskId: undefined }, fn);
}

export function enterTenant(tenantId) {
  if (!isValidTenantId(tenantId)) {
    throw new TenantScopeError('Invalid tenant id: ' + JSON.stringify(tenantId));
  }
  storage.enterWith({ tenantId, taskId: undefined });
}

export function withTask(taskId, fn) {
  if (!isValidTaskId(taskId)) {
    throw new TaskScopeError('Invalid task id: ' + JSON.stringify(taskId));
  }
  if (typeof fn !== 'function') {
    throw new TypeError('withTask(taskId, fn) requires a function');
  }
  return storage.run({ tenantId: currentTenantId(), taskId }, fn);
}

export function enterTask(taskId) {
  if (!isValidTaskId(taskId)) {
    throw new TaskScopeError('Invalid task id: ' + JSON.stringify(taskId));
  }
  storage.enterWith({ tenantId: currentTenantId(), taskId });
}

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
