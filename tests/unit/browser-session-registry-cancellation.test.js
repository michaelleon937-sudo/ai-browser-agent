import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aba-session-cancel-'));
process.env.DATA_DIR = tmpRoot;
process.env.BROWSER_USER_DATA_DIR = path.join(tmpRoot, 'profiles');
process.env.BROWSER_TENANT_ISOLATION = '1';
process.env.BROWSER_MAX_TENANT_CONTEXTS = '8';
process.env.BROWSER_CONTEXT_IDLE_TIMEOUT_MS = '60000';

const { withTenant } = await import('../../browser/tenant-context.js');
const browserApi = (await import('../../browser/index.js')).default;
const { config } = await import('../../config/index.js');
const registry = await import('../../browser/session-registry.js');

let server;
let pageUrl;

async function waitUntil(predicate, timeoutMs = 8000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('Timed out waiting for browser session state.');
}

beforeAll(async () => {
  server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<html><body><h1>session lifecycle test</h1></body></html>');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  pageUrl = `http://127.0.0.1:${server.address().port}/`;
});

afterAll(async () => {
  await registry.closeAll();
  if (server) await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

describe('browser session creation cancellation', () => {
  it('cancels queued tenant creation during closeAll and releases every slot', async () => {
    await registry.closeAll();
    const previousLimit = config.browser.maxTenantContexts;
    config.browser.maxTenantContexts = 1;
    let releaseActive;
    let activeOperation;

    try {
      activeOperation = withTenant('shutdown-owner', async () => {
        await browserApi.navigate(pageUrl);
        await new Promise((resolve) => { releaseActive = resolve; });
      });

      await waitUntil(() => Boolean(registry.getSession('shutdown-owner')));
      const queuedOperation = withTenant('shutdown-waiter', async () => {
        await browserApi.navigate(pageUrl);
        return 'must-not-run';
      }).then(() => 'resolved', () => 'rejected');
      await waitUntil(() => registry.__testing.waitingCount() === 1);

      await registry.closeAll();

      expect(await queuedOperation).toBe('rejected');
      expect(registry.__testing.waitingCount()).toBe(0);
      expect(registry.__testing.activeSlots()).toBe(0);
      expect(registry.listSessions()).toHaveLength(0);

      releaseActive();
      await activeOperation;
    } finally {
      releaseActive?.();
      await activeOperation?.catch(() => {});
      await registry.closeAll();
      config.browser.maxTenantContexts = previousLimit;
    }
  }, 15000);

  it('cancels only the requested tenant pending creation', async () => {
    await registry.closeAll();
    const previousLimit = config.browser.maxTenantContexts;
    config.browser.maxTenantContexts = 1;
    let releaseActive;
    let activeOperation;

    try {
      activeOperation = withTenant('tenant-owner', async () => {
        await browserApi.navigate(pageUrl);
        await new Promise((resolve) => { releaseActive = resolve; });
      });
      await waitUntil(() => Boolean(registry.getSession('tenant-owner')));

      const queuedOperation = withTenant('tenant-to-close', async () => {
        await browserApi.navigate(pageUrl);
        return 'must-not-run';
      }).then(() => 'resolved', () => 'rejected');
      await waitUntil(() => registry.__testing.waitingCount() === 1);

      await registry.closeTenant('tenant-to-close');

      expect(await queuedOperation).toBe('rejected');
      expect(registry.getSession('tenant-to-close')).toBeUndefined();
      expect(registry.getSession('tenant-owner')).toBeDefined();
      expect(registry.__testing.waitingCount()).toBe(0);

      releaseActive();
      await activeOperation;
    } finally {
      releaseActive?.();
      await activeOperation?.catch(() => {});
      await registry.closeAll();
      config.browser.maxTenantContexts = previousLimit;
    }
  }, 15000);
});
