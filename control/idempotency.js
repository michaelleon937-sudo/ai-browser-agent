// control/idempotency.js
// Mutating Control actions require an idempotency key.

import crypto from 'node:crypto';
import { controlIdempotency } from '../database/index.js';

function canonicalize(value) {
  if (Array.isArray(value)) return value.map((item) => canonicalize(item));
  if (value && typeof value === 'object') {
    return Object.keys(value).sort().reduce((result, key) => {
      if (value[key] !== undefined) result[key] = canonicalize(value[key]);
      return result;
    }, {});
  }
  return value;
}

export function hashRequest(toolName, body) {
  return crypto.createHash('sha256').update(`${toolName}:${JSON.stringify(canonicalize(body || {}))}`).digest('hex');
}

// Compatibility with records created before canonical key ordering was added.
export function legacyHashRequest(toolName, body) {
  return crypto.createHash('sha256').update(`${toolName}:${JSON.stringify(body || {})}`).digest('hex');
}

export function parseStoredResult(row) {
  if (!row) return null;
  if (!row.result) return { replayed: true, status: row.status, result: null };
  try {
    return { replayed: true, status: row.status, result: JSON.parse(row.result) };
  } catch {
    return { replayed: true, status: row.status, result: row.result };
  }
}

// Every helper takes tenantId. Keys are only unique per tenant, so an
// unscoped lookup would resolve another tenant's row.

export function lookupIdempotency(key, tenantId) {
  if (!key) return null;
  return controlIdempotency.getByKey(key, tenantId);
}

export function beginIdempotency({ idempotencyKey, operatorId, toolName, requestHash, tenantId }) {
  return controlIdempotency.create({
    idempotencyKey,
    operatorId,
    toolName,
    requestHash,
    status: 'started',
    result: null,
    tenantId,
  });
}

export function completeIdempotency(key, { status, result }, tenantId) {
  return controlIdempotency.update(key, { status, result }, tenantId);
}
