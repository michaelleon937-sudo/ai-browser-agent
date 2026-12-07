// tests/unit/browser-tenant-isolation.test.js
// Regression tests for the cross-tenant browser session leak.
//
// Before this change the browser layer kept one module-level Playwright context
// for the whole process, so every tenant shared cookies, localStorage and login
// state. These tests drive a real Chromium instance and assert that storage set
// by one tenant is invisible to another.

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aba-tenant-'));
process.env.DATA_DIR = tmpRoot;
process.env.BROWSER_USER_DATA_DIR = path.join(tmpRoot, 'profiles');
process.env.BROWSER_TENANT_ISOLATION = '1';
process.env.BROWSER_MAX_TENANT_CONTEXTS = '4';
process.env.BROWSER_CONTEXT_IDLE_TIMEOUT_MS = '60000';

const { withTenant, isValidTenantId, requireTenantId, currentTenantId, TenantScopeError } =
  await import('../../browser/tenant-context.js');
const registry = await import('../../browser/session-registry.js');
const browserApi = (await import('../../browser/index.js')).default;

// localStorage is disabled on data: URLs, so serve a real http origin.
let server;
let PAGE;

async function setMarker(value) {
  await browserApi.navigate(PAGE);
  await browserApi.evaluate(`localStorage.setItem('marker', ${JSON.stringify(value)})`);
}

async function readMarker() {
  await browserApi.navigate(PAGE);
  return browserApi.evaluate("localStorage.getItem('marker')");
}

beforeAll(async () => {
  server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<html><body><h1 id="t">tenant page</h1></body></html>');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  PAGE = `http://127.0.0.1:${server.address().port}/`;
});

afterAll(async () => {
  await registry.closeAll();
  if (server) await new Promise((r) => server.close(r));
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

describe('tenant id validation', () => {
  it('accepts plain ids and rejects path traversal', () => {
    expect(isValidTenantId('tenant-a')).toBe(true);
    expect(isValidTenantId('tenant_a.1')).toBe(true);
    expect(isValidTenantId('../etc')).toBe(false);
    expect(isValidTenantId('a/b')).toBe(false);
    expect(isValidTenantId('')).toBe(false);
    expect(isValidTenantId('a'.repeat(65))).toBe(false);
    expect(isValidTenantId(null)).toBe(false);
  });

  it('refuses to bind an invalid tenant', () => {
    expect(() => withTenant('../escape', () => 1)).toThrow(TenantScopeError);
  });
});

describe('tenant context propagation', () => {
  it('exposes the tenant inside the scope and not outside', async () => {
    expect(currentTenantId()).toBeUndefined();
    const seen = await withTenant('tenant-a', async () => {
      expect(currentTenantId()).toBe('tenant-a');
      await new Promise((r) => setTimeout(r, 1));
      // Still bound after an await, which is what makes this safe for handlers.
      return currentTenantId();
    });
    expect(seen).toBe('tenant-a');
    expect(currentTenantId()).toBeUndefined();
  });

  it('requireTenantId fails loudly outside any scope', () => {
    expect(() => requireTenantId()).toThrow(TenantScopeError);
  });

  it('isolates concurrent tenants from each other', async () => {
    const [a, b] = await Promise.all([
      withTenant('tenant-a', () => currentTenantId()),
      withTenant('tenant-b', () => currentTenantId()),
    ]);
    expect(a).toBe('tenant-a');
    expect(b).toBe('tenant-b');
  });
});

describe('real browser storage isolation', () => {
  it('does not leak localStorage between tenants', async () => {
    await withTenant('tenant-a', () => setMarker('secret-a'));
    await withTenant('tenant-b', () => setMarker('secret-b'));

    const fromA = await withTenant('tenant-a', () => readMarker());
    const fromB = await withTenant('tenant-b', () => readMarker());

    expect(fromA).toBe('secret-a');
    expect(fromB).toBe('secret-b');
  });

  it('gives each tenant a distinct profile directory', () => {
    const a = registry.__testing.profileDirFor('tenant-a');
    const b = registry.__testing.profileDirFor('tenant-b');
    const legacy = registry.__testing.profileDirFor('legacy');
    expect(a).not.toBe(b);
    expect(a.endsWith(path.join('tenants', 'tenant-a'))).toBe(true);
    expect(b.endsWith(path.join('tenants', 'tenant-b'))).toBe(true);
    expect(legacy).toBe(path.join(tmpRoot, 'profiles'));
  });

  it('keeps one session per tenant', () => {
    const sessions = registry.listSessions();
    const ids = sessions.map((s) => s.tenantId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('tenant-a');
    expect(ids).toContain('tenant-b');
  });

  it('a third tenant sees no marker at all', async () => {
    const marker = await withTenant('tenant-c', () => readMarker());
    expect(marker).toBeNull();
  });
});

describe('tenant teardown is scoped', () => {
  it('closing one tenant leaves the others intact', async () => {
    await registry.closeTenant('tenant-c');
    expect(registry.getSession('tenant-c')).toBeUndefined();
    expect(registry.getSession('tenant-a')).toBeDefined();

    const stillThere = await withTenant('tenant-a', () => readMarker());
    expect(stillThere).toBe('secret-a');
  });
});
