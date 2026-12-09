import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { withTenant } from '../../browser/tenant-context.js';
import {
  listWorkspaceFiles,
  readWorkspaceFile,
  writeWorkspaceFile,
  searchWorkspaceFiles,
  runWorkspaceCheck,
  __testing,
} from '../../agent/workspace/index.js';

const cleanupRoots = new Set();

function tenantRoot(tenantId) {
  return withTenant(tenantId, () => {
    const root = __testing.getTenantWorkspaceRoot();
    cleanupRoots.add(root);
    return root;
  });
}

afterEach(() => {
  for (const root of cleanupRoots) fs.rmSync(root, { recursive: true, force: true });
  cleanupRoots.clear();
});

describe('tenant engineering workspace', () => {
  it('persists files within one tenant and keeps another tenant isolated', () => {
    const tenantA = 'workspace-tenant-a';
    const tenantB = 'workspace-tenant-b';
    tenantRoot(tenantA);
    tenantRoot(tenantB);

    const saved = withTenant(tenantA, () => writeWorkspaceFile({
      path: 'src/app.js',
      content: 'export const answer = 42;\n',
    }));
    expect(saved.ok).toBe(true);
    const read = withTenant(tenantA, () => readWorkspaceFile({ path: 'src/app.js' }));
    expect(read.content).toContain('answer = 42');

    const otherTenantFiles = withTenant(tenantB, () => listWorkspaceFiles());
    expect(otherTenantFiles.files).toEqual([]);
    expect(() => withTenant(tenantB, () => readWorkspaceFile({ path: 'src/app.js' }))).toThrow();
  });

  it('lists and searches safe files without exposing absolute paths', () => {
    const tenantId = 'workspace-list-search';
    tenantRoot(tenantId);
    withTenant(tenantId, () => {
      writeWorkspaceFile({ path: 'src/app.js', content: 'export const customerStatus = "active";\n' });
      writeWorkspaceFile({ path: '.env.example', content: 'API_TOKEN=\n' });
      expect(() => writeWorkspaceFile({ path: '.env', content: 'API_TOKEN=secret-value\n' })).toThrow();
    });
    const listing = withTenant(tenantId, () => listWorkspaceFiles());
    expect(listing.files.some((item) => item.path === 'src/app.js')).toBe(true);
    expect(listing.files.some((item) => item.path === '.env')).toBe(false);
    const search = withTenant(tenantId, () => searchWorkspaceFiles({ query: 'customerStatus' }));
    expect(search.results).toHaveLength(1);
    expect(search.results[0].path).toBe('src/app.js');
    expect(search.results[0].path.startsWith('/')).toBe(false);
  });

  it('rejects traversal, absolute paths and sensitive files', () => {
    const tenantId = 'workspace-path-guard';
    tenantRoot(tenantId);
    expect(() => withTenant(tenantId, () => readWorkspaceFile({ path: '../outside.txt' }))).toThrow(/relative paths|traversal/i);
    expect(() => withTenant(tenantId, () => writeWorkspaceFile({ path: '/tmp/outside.txt', content: 'no' }))).toThrow(/relative paths/i);
    expect(() => withTenant(tenantId, () => writeWorkspaceFile({ path: '.env', content: 'SECRET=value' }))).toThrow(/protected or sensitive/i);
    expect(() => withTenant(tenantId, () => readWorkspaceFile({ path: 'credentials.json' }))).toThrow(/protected or sensitive/i);
  });

  it('rejects symlinks that point outside the tenant workspace', () => {
    const tenantId = 'workspace-symlink-guard';
    const root = tenantRoot(tenantId);
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'workspace-outside-'));
    fs.writeFileSync(path.join(outside, 'leak.txt'), 'private');
    fs.symlinkSync(outside, path.join(root, 'escape'), 'dir');
    expect(() => withTenant(tenantId, () => readWorkspaceFile({ path: 'escape/leak.txt' }))).toThrow(/symlink/i);
    fs.rmSync(outside, { recursive: true, force: true });
  });

  it('runs syntax checks without executing the file and rejects unsupported checks', async () => {
    const tenantId = 'workspace-syntax-check';
    tenantRoot(tenantId);
    withTenant(tenantId, () => writeWorkspaceFile({ path: 'src/valid.mjs', content: 'export const ok = true;\n' }));
    const valid = await withTenant(tenantId, () => runWorkspaceCheck({ check: 'syntax', file: 'src/valid.mjs' }));
    expect(valid.status).toBe('PASSED');
    withTenant(tenantId, () => writeWorkspaceFile({ path: 'src/invalid.js', content: 'export const = ;\n' }));
    const invalid = await withTenant(tenantId, () => runWorkspaceCheck({ check: 'syntax', file: 'src/invalid.js' }));
    expect(invalid.status).toBe('FAILED');
    await expect(withTenant(tenantId, () => runWorkspaceCheck({ check: 'arbitrary-shell', file: 'src/valid.mjs' })))
      .rejects.toThrow(/Unsupported workspace check/);
  });

  it('uses the nearest package.json module type when checking .js files', async () => {
    const tenantId = 'workspace-module-syntax-check';
    tenantRoot(tenantId);
    withTenant(tenantId, () => {
      writeWorkspaceFile({ path: 'package.json', content: JSON.stringify({ type: 'module' }) });
      writeWorkspaceFile({ path: 'src/valid.js', content: 'export const ok = true;\n' });
    });
    const valid = await withTenant(tenantId, () => runWorkspaceCheck({ check: 'syntax', file: 'src/valid.js' }));
    expect(valid.status).toBe('PASSED');
    withTenant(tenantId, () => writeWorkspaceFile({ path: 'src/invalid.js', content: 'export const = ;\n' }));
    const invalid = await withTenant(tenantId, () => runWorkspaceCheck({ check: 'syntax', file: 'src/invalid.js' }));
    expect(invalid.status).toBe('FAILED');
  });

  it('blocks every code-executing check unless the Docker sandbox is explicitly enabled', async () => {
    const tenantId = 'workspace-docker-disabled';
    tenantRoot(tenantId);
    for (const check of ['unit', 'integration', 'full', 'lint', 'typecheck', 'build']) {
      const result = await withTenant(tenantId, () => runWorkspaceCheck({ check }));
      expect(result).toMatchObject({ ok: false, status: 'BLOCKED', reason: 'DOCKER_SANDBOX_DISABLED', check });
    }
  });

  it('builds a no-network, least-privilege Docker command with no shell', () => {
    const args = __testing.buildDockerRunArgs('/tmp/tenant-workspace', 'node:20-alpine', 'test');
    expect(args).toContain('--pull=never');
    expect(args).toContain('--network=none');
    expect(args).toContain('--read-only');
    expect(args).toContain('--cap-drop=ALL');
    expect(args).toContain('--security-opt=no-new-privileges');
    expect(args).not.toContain('--privileged');
    expect(args).toContain('npm');
    expect(args).toContain('run');
  });
});
