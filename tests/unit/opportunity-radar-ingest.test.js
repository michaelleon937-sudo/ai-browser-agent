import { describe, expect, it } from 'vitest';
import { withTenant } from '../../browser/tenant-context.js';
import { ingestNexoraOpportunity, listRadarOpportunities } from '../../miracle/opportunity-radar.js';

describe('Nexora opportunity ingestion', () => {
  it('deduplicates repeated imports and isolates radar data by tenant', () => {
    const tenantA = `tenant-a-${Date.now()}`;
    const tenantB = `tenant-b-${Date.now()}`;
    const payload = { externalId: 'nexora-opportunity-5001', title: 'East Africa technology expansion', summary: 'Publicly sourced opportunity', country: 'Tanzania', sector: 'Technology', evidenceUrls: ['https://example.com/opportunity'] };
    const first = withTenant(tenantA, () => ingestNexoraOpportunity(payload));
    const second = withTenant(tenantA, () => ingestNexoraOpportunity({ ...payload, title: 'East Africa technology expansion updated' }));
    const tenantAItems = withTenant(tenantA, () => listRadarOpportunities({ limit: 20 }));
    const tenantBItems = withTenant(tenantB, () => listRadarOpportunities({ limit: 20 }));

    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.id).toBe(first.id);
    expect(tenantAItems).toHaveLength(1);
    expect(tenantAItems[0].title).toContain('updated');
    expect(tenantBItems).toHaveLength(0);
  });
});
