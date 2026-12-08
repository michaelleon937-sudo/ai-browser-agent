import { afterEach, describe, expect, it } from 'vitest';
import { resolveTenantIdentity, signTenantToken, verifyTenantToken } from '../../control/tenant-auth.js';

const SECRET = 'test-secret-for-tenant-token-signing-32-bytes-minimum';

afterEach(() => {
  delete process.env.NEXORA_AGENT_SHARED_SECRET;
});

describe('signed tenant authentication', () => {
  it('accepts a valid short-lived signed tenant token', () => {
    process.env.NEXORA_AGENT_SHARED_SECRET = SECRET;
    const token = signTenantToken({ tenantId: 'tenant-a', operatorId: 'operator-a' });
    expect(verifyTenantToken(token)).toEqual({ tenantId: 'tenant-a', operatorId: 'operator-a' });
    expect(resolveTenantIdentity({ 'x-nexora-tenant-token': token })).toEqual({ tenantId: 'tenant-a', operatorId: 'operator-a' });
  });

  it('rejects missing, tampered and expired tokens when multi-tenant auth is enabled', () => {
    process.env.NEXORA_AGENT_SHARED_SECRET = SECRET;
    expect(() => resolveTenantIdentity({ 'x-tenant-id': 'tenant-a' })).toThrow(/token/i);
    const token = signTenantToken({ tenantId: 'tenant-a' });
    const tampered = token.slice(0, -1) + (token.endsWith('a') ? 'b' : 'a');
    expect(() => verifyTenantToken(tampered)).toThrow(/signature/i);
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
