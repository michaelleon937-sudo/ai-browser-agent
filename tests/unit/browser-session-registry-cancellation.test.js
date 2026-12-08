import { describe, it, expect } from 'vitest';
import { withTenant } from '../../browser/tenant-context.js';
import { config } from '../../config/index.js';
import * as registry from '../../browser/session-registry.js';

async function waitUntil(predicate, timeoutMs = 5000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('Timed out waiting for browser session state.');
}

describe('browser session creation cancellation', () => {
  it('cancels queued tenant creation during closeAll and releases every slot', async () => {
    await registry.closeAll();
    const previousLimit = config.browser.maxTenantContexts;
    config.browser.maxTenantContexts = 1;
    let releaseActive;
    let activeOperation;

    try {
      activeOperation = withTenant('shutdown-owner', () => new Promise((resolve) => {
        releaseActive = resolve;
      }));

      await waitUntil(() => Boolean(registry.getSession('shutdown-owner')));
      const queuedOperation = withTenant('shutdown-waiter', () => 'must-not-run')
        .then(() => 'resolved', () => 'rejected');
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
  });

  it('cancels only the requested tenant pending creation', async () => {
    await registry.closeAll();
    const previousLimit = config.browser.maxTenantContexts;
    config.browser.maxTenantContexts = 1;
    let releaseActive;
    let activeOperation;

    try {
      activeOperation = withTenant('tenant-owner', () => new Promise((resolve) => {
        releaseActive = resolve;
      }));
      await waitUntil(() => Boolean(registry.getSession('tenant-owner')));

      const queuedOperation = withTenant('tenant-to-close', () => 'must-not-run')
        .then(() => 'resolved', () => 'rejected');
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
  });
});
