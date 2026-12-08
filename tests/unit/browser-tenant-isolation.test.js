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
process.env.BROWSER_MAX_TENANT_CONTEXTS = '8';
process.env.BROWSER_CONTEXT_IDLE_TIMEOUT_MS = '60000';
process.env.NODE_ENV = 'test';
process.env.CONTROL_BROWSER_ALLOWLIST = '127.0.0.1';
// This file uses an ephemeral loopback HTTP server only as an isolated test fixture.
process.env.CONTROL_BROWSER_ALLOW_LOOPBACK_TEST_TARGETS = 'true';

const { withTenant, withTask, isValidTenantId, isValidTaskId, requireTenantId, requireTaskId, currentTenantId, currentTaskId, TenantScopeError, TaskScopeError } =
  await import('../../browser/tenant-context.js');
const registry = await import('../../browser/session-registry.js');
const { closeTask } = registry;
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
    expect(isValidTaskId('task-1.run_2')).toBe(true);
    expect(isValidTaskId('../escape')).toBe(false);
    expect(isValidTaskId('a/b')).toBe(false);
  });

  it('refuses to bind an invalid tenant', () => {
    expect(() => withTenant('../escape', () => 1)).toThrow(TenantScopeError);
    expect(() => withTask('../escape', () => 1)).toThrow(TaskScopeError);
    expect(() => requireTaskId()).toThrow(TaskScopeError);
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

  it('binds a task to the current tenant across async work', async () => {
    const result = await withTenant('tenant-a', () => withTask('task-a.run-1', async () => {
      expect(currentTenantId()).toBe('tenant-a');
      expect(currentTaskId()).toBe('task-a.run-1');
      expect(requireTaskId()).toBe('task-a.run-1');
      await new Promise((resolve) => setTimeout(resolve, 1));
      return { tenantId: currentTenantId(), taskId: currentTaskId() };
    }));
    expect(result).toEqual({ tenantId: 'tenant-a', taskId: 'task-a.run-1' });
    expect(currentTenantId()).toBeUndefined();
    expect(currentTaskId()).toBeUndefined();
  });

  it('clears the previous task when switching tenants', async () => {
    const taskId = await withTenant('tenant-a', () => withTask('task-a', () =>
      withTenant('tenant-b', () => currentTaskId())
    ));
    expect(taskId).toBeUndefined();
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

  it('gives each tenant and task a distinct profile directory', () => {
    const a = registry.__testing.profileDirFor('tenant-a');
    const b = registry.__testing.profileDirFor('tenant-b');
    const taskA = registry.__testing.profileDirFor('tenant-a', 'task-one');
    const taskB = registry.__testing.profileDirFor('tenant-a', 'task-two');
    const legacy = registry.__testing.profileDirFor('legacy');
    const legacyTask = registry.__testing.profileDirFor('legacy', 'task-one');
    expect(a).not.toBe(b);
    expect(a.endsWith(path.join('tenants', 'tenant-a'))).toBe(true);
    expect(b.endsWith(path.join('tenants', 'tenant-b'))).toBe(true);
    expect(taskA).not.toBe(taskB);
    expect(taskA.endsWith(path.join('tenants', 'tenant-a', 'tasks', 'task-one'))).toBe(true);
    expect(legacy).toBe(path.join(tmpRoot, 'profiles'));
    expect(legacyTask).toBe(path.join(tmpRoot, 'profiles', 'tasks', 'task-one'));
  });

  it('keeps each tenant/task session uniquely keyed', () => {
    const sessions = registry.listSessions();
    const keys = sessions.map((s) => s.tenantId + ':' + (s.taskId || 'default'));
    expect(new Set(keys).size).toBe(keys.length);
    expect(sessions.map((s) => s.tenantId)).toContain('tenant-a');
    expect(sessions.map((s) => s.tenantId)).toContain('tenant-b');
  });

  it('does not leak localStorage between tasks belonging to the same tenant', async () => {
    await withTenant('tenant-a', () => withTask('task-one', () => setMarker('secret-task-one')));
    await withTenant('tenant-a', () => withTask('task-two', () => setMarker('secret-task-two')));
    const fromOne = await withTenant('tenant-a', () => withTask('task-one', () => readMarker()));
    const fromTwo = await withTenant('tenant-a', () => withTask('task-two', () => readMarker()));
    expect(fromOne).toBe('secret-task-one');
    expect(fromTwo).toBe('secret-task-two');
  });

  it('closes only the requested task session', async () => {
    await withTenant('tenant-a', () => withTask('task-close-one', () => setMarker('one')));
    await withTenant('tenant-a', () => withTask('task-close-two', () => setMarker('two')));
    expect(registry.getSession('tenant-a', 'task-close-one')).toBeDefined();
    expect(registry.getSession('tenant-a', 'task-close-two')).toBeDefined();
    await closeTask('tenant-a', 'task-close-one');
    expect(registry.getSession('tenant-a', 'task-close-one')).toBeUndefined();
    expect(registry.getSession('tenant-a', 'task-close-two')).toBeDefined();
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
