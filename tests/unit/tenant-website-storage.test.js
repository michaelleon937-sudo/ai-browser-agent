import { afterAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tenant-website-storage-'));
process.env.WEBSITE_SAMPLES_DIR = root;
const { resolveSampleDir } = await import('../../integrations/website-gen.js');
const { withTenant } = await import('../../browser/tenant-context.js');

afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

describe('tenant website sample storage', () => {
  it('preserves legacy paths and isolates non-legacy tenant paths', () => {
    const legacy = resolveSampleDir('website_abc123');
    const tenant = withTenant('tenant-a', () => resolveSampleDir('website_abc123'));
    expect(legacy).toBe(path.join(root, 'website_abc123'));
    expect(tenant).toBe(path.join(root, 'tenants', 'tenant-a', 'website_abc123'));
    expect(tenant).not.toBe(legacy);
  });
});
