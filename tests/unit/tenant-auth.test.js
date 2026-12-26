import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';

vi.mock('../../database/index.js', () => ({ LEGACY_TENANT: 'legacy' }));

import { resolveTenantIdentity, signTenantToken, verifyTenantToken } from '../../control/tenant-auth.js';

const SECRET = 'test-secret-for-tenant-token-signing-32-bytes-minimum';

afterEach(() => {
  delete process.env.NEXORA_AGENT_SHARED_SECRET;
});

describe('signed tenant authentication', () => {
  it('accepts a valid short-lived signed tenant token', () => {
    process.env.NEXORA_AGENT_SHARED_SECRET = SECRET;
    const expected = { tenantId: 'tenant-a', operatorId: 'operator-a', capabilities: ['fleet:read', 'browser:research'] };
    const token = signTenantToken(expected);
    expect(verifyTenantToken(token)).toEqual(expected);
    expect(resolveTenantIdentity({ 'x-nexora-tenant-token': token })).toEqual(expected);
  });

  it('rejects missing, tampered and expired tokens when multi-tenant auth is enabled', () => {
    process.env.NEXORA_AGENT_SHARED_SECRET = SECRET;
    expect(() => resolveTenantIdentity({ 'x-tenant-id': 'tenant-a' })).toThrow(/token/i);
    const token = signTenantToken({ tenantId: 'tenant-a' });
    const tampered = token.slice(0, -1) + (token.endsWith('a') ? 'b' : 'a');
    expect(() => verifyTenantToken(tampered)).toThrow(/signature/i);

    const now = Math.floor(Date.now() / 1000);
    const expiredClaims = {
      iss: 'nexora-intelligence',
      aud: 'ai-browser-agent-control',
      typ: 'tenant',
      tenantId: 'tenant-a',
      sub: 'operator-a',
      capabilities: ['fleet:read'],
      iat: now - 120,
      exp: now - 60,
      jti: 'expired-tenant-token-test',
    };
    const payload = Buffer.from(JSON.stringify(expiredClaims)).toString('base64url');
    const signature = createHmac('sha256', SECRET).update(payload).digest('base64url');
    const expired = 'v1.' + payload + '.' + signature;
    expect(() => verifyTenantToken(expired)).toThrow(/expired or invalid token claims/i);
    expect(() => resolveTenantIdentity({ 'x-nexora-tenant-token': expired })).toThrow(/expired or invalid token claims/i);
  });

  it('rejects invalid capability claims before token creation', () => {
    process.env.NEXORA_AGENT_SHARED_SECRET = SECRET;
    expect(() => signTenantToken({ tenantId: 'tenant-a', capabilities: ['*'] })).toThrow(/capabilities/i);
    expect(() => signTenantToken({ tenantId: 'tenant-a', capabilities: ['fleet:read', 42] })).toThrow(/capabilities/i);
  });

  it('rejects unsafe tenant identifiers before token creation', () => {
    process.env.NEXORA_AGENT_SHARED_SECRET = SECRET;
    expect(() => signTenantToken({ tenantId: '../tenant-a' })).toThrow(/tenantId/i);
  });

  it('ignores unsigned tenant headers in legacy single-tenant mode', () => {
    delete process.env.NEXORA_AGENT_SHARED_SECRET;
    expect(resolveTenantIdentity({ 'x-tenant-id': 'tenant-b' }, 'legacy-operator'))
      .toEqual({ tenantId: 'legacy', operatorId: 'legacy-operator' });
  });
});
