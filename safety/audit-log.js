// safety/audit-log.js
// Audit-grade Logging — every decision with human-readable reason.

import { nanoid } from 'nanoid';
import { kv } from '../database/index.js';

const AUDIT_PREFIX = 'safety:audit:';

/**
 * Write an audit entry.
 */
export function auditLog({
  actor = 'system',
  action,
  resource = null,
  decision = null,
  reason = '',
  risk = null,
  toolName = null,
  journeyId = null,
  agentId = null,
  metadata = {},
} = {}) {
  const id = nanoid(12);
  const entry = {
    id,
    actor,
    action,
    resource,
    decision,
    reason: String(reason || ''),
    risk,
    toolName,
    journeyId,
    agentId,
    metadata,
    at: new Date().toISOString(),
  };
  kv.set(`${AUDIT_PREFIX}${id}`, entry);
  const index = kv.get('safety:audit:index') || [];
  index.unshift(id);
  kv.set('safety:audit:index', index.slice(0, 1000));
  return entry;
}

export function listAuditLog({ limit = 50, agentId, journeyId, action } = {}) {
  const index = kv.get('safety:audit:index') || [];
  let items = index.map((id) => kv.get(`${AUDIT_PREFIX}${id}`)).filter(Boolean);
  if (agentId) items = items.filter((e) => e.agentId === agentId);
  if (journeyId) items = items.filter((e) => e.journeyId === journeyId);
  if (action) items = items.filter((e) => e.action === action);
  return items.slice(0, limit);
}

export function formatAuditForHuman(entry) {
  if (!entry) return '';
  const parts = [
    `[${entry.at}]`,
    entry.actor,
    entry.action,
    entry.decision ? `→ ${entry.decision}` : '',
    entry.reason ? `because: ${entry.reason}` : '',
    entry.toolName ? `tool=${entry.toolName}` : '',
    entry.agentId ? `agent=${entry.agentId}` : '',
    entry.risk ? `risk=${entry.risk}` : '',
  ].filter(Boolean);
  return parts.join(' ');
}
