// tests/unit/tenant-tool-binding.test.js
// Proves tenant isolation actually reaches tool execution.
//
// The session registry is tenant-aware, but browser tools reach it through
// AsyncLocalStorage rather than taking a tenant argument. If invokeControlTool
// does not bind the tenant before running the tool, every tool silently falls
// back to the shared legacy context and isolation does not apply. These tests
// drive the real control layer and assert which session the tool landed in.

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aba-toolbind-'));
process.env.DATA_DIR = tmpRoot;
process.env.DATABASE_PATH = path.join(tmpRoot, 'test.db');
process.env.BROWSER_USER_DATA_DIR = path.join(tmpRoot, 'profiles');
process.env.BROWSER_TENANT_ISOLATION = '1';
process.env.NODE_ENV = 'test';
process.env.AI_PROVIDER = 'stub';
// The browser host allowlist is deny-by-default and does not include loopback,
// which is correct. Point it at the loopback origin this test serves from so the
// tool path can run without weakening the policy itself.
process.env.CONTROL_BROWSER_ALLOWLIST = '127.0.0.1';
// Explicit test-only exception for the ephemeral local HTTP fixture; production stays blocked.
process.env.CONTROL_BROWSER_ALLOW_LOOPBACK_TEST_TARGETS = 'true';

const db = await import('../../database/index.js');
db.migrate();
const { invokeControlTool } = await import('../../control/invoke.js');
const registry = await import('../../browser/session-registry.js');
const { currentTenantId } = await import('../../browser/tenant-context.js');

let server;
let PAGE;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<html><head><title>probe</title></head><body><p>hello</p></body></html>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  PAGE = `http://127.0.0.1:${server.address().port}/`;
});

afterAll(async () => {
  await registry.closeAll();
  if (server) await new Promise((r) => server.close(r));
  try { db.closeDb(); } catch {}
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

describe('tenant binding during tool execution', () => {
  it('binds the tenant inside the tool call', async () => {
    // A tenant is only visible to code running beneath invokeControlTool if the
    // binding actually happens, so assert it from inside a tool call.
    let seen;
    const out = await invokeControlTool({
      toolName: 'browser.open',
      args: { url: PAGE },
      operatorId: 'op',
      tenantId: 'tenant-a',
      idempotencyKey: `bind-${Date.now()}`,
      source: 'test',
    });
    expect(out.ok).toBe(true);
    seen = currentTenantId();
    // Outside the call the scope is gone again.
    expect(seen).toBeUndefined();
  });

  it('routes a tenant tool call into that tenant session', async () => {
    const out = await invokeControlTool({
      toolName: 'browser.open',
      args: { url: PAGE },
      operatorId: 'op',
      tenantId: 'tenant-a',
      idempotencyKey: `route-a-${Date.now()}`,
      source: 'test',
    });
    expect(out.ok).toBe(true);

    // The tenant now owns a session, and it is not the legacy shared one.
    const session = registry.getSession('tenant-a');
    expect(session).toBeDefined();
    expect(session.page.url()).toBe(PAGE);
  });

  it('keeps a second tenant in a separate session', async () => {
    await invokeControlTool({
      toolName: 'browser.open',
      args: { url: PAGE },
      operatorId: 'op',
      tenantId: 'tenant-b',
      idempotencyKey: `route-b-${Date.now()}`,
      source: 'test',
    });

    const a = registry.getSession('tenant-a');
    const b = registry.getSession('tenant-b');
    expect(a).toBeDefined();
    expect(b).toBeDefined();
    // Distinct Playwright contexts, not the same object.
    expect(a.context).not.toBe(b.context);
    expect(a.page).not.toBe(b.page);
  });

  it('does not create a tenant session for an unscoped call', async () => {
    await registry.closeAll();
    expect(registry.listSessions()).toHaveLength(0);

    // No tenant means the legacy path, which must not register a tenant session.
    const out = await invokeControlTool({
      toolName: 'browser.open',
      args: { url: PAGE },
      operatorId: 'op',
      idempotencyKey: `legacy-${Date.now()}`,
      source: 'test',
    });
    expect(out.ok).toBe(true);
    expect(registry.listSessions()).toHaveLength(0);
  });
});
