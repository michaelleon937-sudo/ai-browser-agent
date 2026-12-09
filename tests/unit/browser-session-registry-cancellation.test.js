import { afterAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aba-session-cancel-'));
process.env.DATA_DIR = tmpRoot;
process.env.BROWSER_USER_DATA_DIR = path.join(tmpRoot, 'profiles');
process.env.BROWSER_TENANT_ISOLATION = '1';
process.env.BROWSER_MAX_TENANT_CONTEXTS = '8';
process.env.BROWSER_CONTEXT_IDLE_TIMEOUT_MS = '60000';

const registry = await import('../../browser/session-registry.js');
const { config } = await import('../../config/index.js');

async function waitUntil(predicate, timeoutMs = 8000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('Timed out waiting for browser session state.');
}

afterAll(async () => {
  await registry.closeAll();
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
      activeOperation = registry.withTenantPage('shutdown-owner', async () => {
        await new Promise((resolve) => { releaseActive = resolve; });
      });

      await waitUntil(() => typeof releaseActive === 'function');
      const queuedOperation = registry.withTenantPage('shutdown-waiter', async () => 'must-not-run').then(() => 'resolved', () => 'rejected');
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
      activeOperation = registry.withTenantPage('tenant-owner', async () => {
        await new Promise((resolve) => { releaseActive = resolve; });
      });
      await waitUntil(() => typeof releaseActive === 'function');

      const queuedOperation = registry.withTenantPage('tenant-to-close', async () => 'must-not-run').then(() => 'resolved', () => 'rejected');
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
