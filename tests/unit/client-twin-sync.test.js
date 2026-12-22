import { describe, expect, it } from 'vitest';
import { withTenant } from '../../browser/tenant-context.js';
import { listTwins, syncTwinsFromNexora } from '../../miracle/client-twin.js';

describe('Nexora Client Twin batch synchronization', () => {
  it('upserts Nexora client context and isolates records by tenant', () => {
    const tenantA = `twin-a-${Date.now()}`;
    const tenantB = `twin-b-${Date.now()}`;
    const result = withTenant(tenantA, () => syncTwinsFromNexora([{
      clientId: 'nexora-prospect-100',
      name: 'East Africa Systems Ltd',
      country: 'Tanzania',
      sector: 'Technology',
      email: 'info@example.com',
      phone: '+255700000000',
      identifiedNeed: 'Cloud migration',
      serviceFit: 'AI automation',
      pipelineStatus: 'qualified',
      leadScore: 82,
      leadGrade: 'A',
      updatedAt: '2026-12-22T06:00:00.000Z',
    }]));
    const twinsA = withTenant(tenantA, () => listTwins({ limit: 20 }));
    const twinsB = withTenant(tenantB, () => listTwins({ limit: 20 }));

    expect(result).toMatchObject({ synced: 1, failed: 0, clientIds: ['nexora-prospect-100'] });
    expect(twinsA).toHaveLength(1);
    expect(twinsA[0].preferences).toMatchObject({ identifiedNeed: 'Cloud migration', serviceFit: 'AI automation', leadScore: 82, leadGrade: 'A' });
    expect(twinsA[0].contact.email).toBe('info@example.com');
    expect(twinsB).toHaveLength(0);
  });

  it('rejects batches larger than 100 records', () => {
    expect(() => syncTwinsFromNexora(Array.from({ length: 101 }, (_, index) => ({ clientId: `c-${index}` })))).toThrow(/at most 100/);
  });
});
