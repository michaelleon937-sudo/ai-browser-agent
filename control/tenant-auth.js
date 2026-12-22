// Signed tenant authentication for multi-tenant Control and MCP requests.
// Tenant IDs are never accepted from unsigned request headers or tool arguments.
import crypto from 'node:crypto';
import { LEGACY_TENANT } from '../database/index.js';
import { isValidTenantId } from '../browser/tenant-context.js';
import { runWithTenantContext } from './tenant-context.js';

const ISSUER = 'nexora-intelligence';
const AUDIENCE = 'ai-browser-agent-control';

function getSecret() {
  const value = String(process.env.NEXORA_AGENT_SHARED_SECRET || '');
  if (value.length < 32) {
    const error = new Error('NEXORA_AGENT_SHARED_SECRET is not configured');
    error.status = 503;
    throw error;
  }
  return value;
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ''));
  const right = Buffer.from(String(b || ''));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

export function signTenantToken({ tenantId, operatorId, capabilities = [], ttlSeconds = 300 } = {}, secretOverride) {
  if (!isValidTenantId(tenantId)) throw new Error('A valid tenantId is required');
  if (!Number.isInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > 600) throw new Error('ttlSeconds must be between 1 and 600');
  if (!Array.isArray(capabilities) || capabilities.length > 64 || capabilities.some((value) => typeof value !== 'string' || !/^[a-z][a-z0-9:_-]{1,63}$/.test(value))) throw new Error('capabilities must be an array of valid capability names');
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: ISSUER,
    aud: AUDIENCE,
    typ: 'tenant',
    tenantId,
    sub: operatorId || tenantId,
    capabilities: [...new Set(capabilities)],
    iat: now,
    exp: now + ttlSeconds,
    jti: crypto.randomUUID(),
  };
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const signature = crypto.createHmac('sha256', secretOverride || getSecret()).update(body).digest('base64url');
  return `v1.${body}.${signature}`;
}

export function verifyClaims(token, expectedType, audience, maxTtlSeconds, secretOverride) {
  if (typeof token !== 'string' || token.length > 8192) throw Object.assign(new Error('Signed Nexora token required'), { status: 401 });
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') throw Object.assign(new Error('Malformed signed token'), { status: 401 });
  const key = String(secretOverride || process.env.NEXORA_AGENT_SHARED_SECRET || '');
  if (key.length < 32) throw Object.assign(new Error('NEXORA_AGENT_SHARED_SECRET is not configured'), { status: 503 });
  const expected = crypto.createHmac('sha256', key).update(parts[1]).digest('base64url');
  if (!safeEqual(parts[2], expected)) throw Object.assign(new Error('Invalid token signature'), { status: 401 });
  let claims;
  try { claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')); }
  catch { throw Object.assign(new Error('Invalid token payload'), { status: 401 }); }
  const now = Math.floor(Date.now() / 1000);
  if (claims.iss !== ISSUER || claims.aud !== audience || claims.typ !== expectedType
    || !isValidTenantId(claims.tenantId) || !Number.isInteger(claims.iat)
    || !Number.isInteger(claims.exp) || claims.iat > now + 30
    || claims.exp <= now || claims.exp - claims.iat > maxTtlSeconds) {
    throw Object.assign(new Error('Expired or invalid token claims'), { status: 401 });
  }
  if (expectedType === 'tenant' && (!Array.isArray(claims.capabilities) || claims.capabilities.length > 64 || claims.capabilities.some((value) => typeof value !== 'string' || !/^[a-z][a-z0-9:_-]{1,63}$/.test(value)))) throw Object.assign(new Error('Invalid tenant capability claims'), { status: 401 });
  return claims;
}

export function verifyTenantToken(token, secretOverride) {
  const claims = verifyClaims(token, 'tenant', AUDIENCE, 600, secretOverride);
  return { tenantId: claims.tenantId, operatorId: String(claims.sub || claims.tenantId), capabilities: claims.capabilities }; 
}

export function authenticateTenantToken(headers = {}) {
  const raw = headers['x-nexora-tenant-token'] ?? headers['X-Nexora-Tenant-Token'];
  const token = Array.isArray(raw) ? raw[0] : raw;
  return verifyTenantToken(token);
}

export function resolveTenantIdentity(headers = {}, fallbackOperator = 'control-operator') {
  // No shared secret means single-tenant compatibility only. Once the shared
  // secret is configured, every request must carry a short-lived signed token.
  if (!process.env.NEXORA_AGENT_SHARED_SECRET) {
    return { tenantId: LEGACY_TENANT, operatorId: fallbackOperator };
  }
  return authenticateTenantToken(headers);
}

export function tenantContextMiddleware(req, res, next) {
  try {
    const identity = resolveTenantIdentity(req.headers, req.controlAuth?.operatorId || 'control-operator');
    req.nexoraTenant = identity;
    if (identity.tenantId === LEGACY_TENANT) return next();
    return runWithTenantContext(identity, () => next());
  } catch (error) {
    return res.status(error.status || 401).json({ ok: false, error: error.message || 'Tenant authentication failed' });
  }
}
