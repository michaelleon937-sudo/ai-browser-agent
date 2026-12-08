// browser/session-registry.js
// Per-tenant Playwright context pool.
//
// One Chromium browser process is shared, but each tenant gets its own
// persistent context rooted at its own profile directory. Persistent contexts
// cannot share a user data dir, so per-tenant directories are what actually
// isolate cookies, localStorage and IndexedDB between tenants.
//
// Concurrency is bounded: at most config.browser.maxTenantContexts contexts are
// open at once. Beyond that, callers wait for a slot rather than each spawning
// an unbounded number of Chromium processes. Idle contexts are closed after
// config.browser.contextIdleTimeoutMs so memory is released.

import { chromium } from 'playwright';
import path from 'node:path';
import fs from 'node:fs';
import { config } from '../config/index.js';

const sessions = new Map(); // tenantId -> session
const waiters = []; // queued acquire() resolvers
let launchingBrowser = null;
let browser = null;
let sweeper = null;
let activeSlots = 0;

function profileDirFor(tenantId) {
  // The legacy partition keeps the pre-isolation profile path so existing
  // cookies and authenticated sessions are not silently abandoned.
  if (tenantId === 'legacy') return config.browser.userDataDir;
  return path.join(config.browser.userDataDir, 'tenants', tenantId);
}

async function ensureBrowser() {
  if (browser && browser.isConnected()) return browser;
  if (launchingBrowser) return launchingBrowser;
  launchingBrowser = (async () => {
    browser = await chromium.launch({
      headless: config.browser.headless,
      args: [
        '--disable-blink-features=AutomationControlled',
        '--no-sandbox',
        '--disable-dev-shm-usage',
      ],
      timeout: config.browser.launchTimeoutMs,
    });
    browser.on('disconnected', () => {
      browser = null;
      // Every context died with the process. Release their slots too, or the
      // pool would stay exhausted after a single crash and no tenant could
      // ever launch again.
      for (const session of sessions.values()) {
        clearTimeout(session.idleTimer);
        if (session.holdsSlot) releaseSlot();
      }
      sessions.clear();
    });
    return browser;
  })();
  try {
    return await launchingBrowser;
  } finally {
    launchingBrowser = null;
  }
}

function startSweeper() {
  if (sweeper) return;
  sweeper = setInterval(() => {
    const now = Date.now();
    for (const [tenantId, session] of sessions) {
      if (session.active === 0 && now - session.lastUsed > config.browser.contextIdleTimeoutMs) {
        closeSession(tenantId).catch(() => {});
      }
    }
  }, Math.min(config.browser.contextIdleTimeoutMs, 60_000));
  sweeper.unref?.();
}

async function closeSession(tenantId) {
  const session = sessions.get(tenantId);
  if (!session) return;
  sessions.delete(tenantId);
  clearTimeout(session.idleTimer);
  try {
    await session.context.close();
  } catch {}
  // Only a session that actually holds a slot may release one. Releasing
  // unconditionally would decrement another tenant's slot and eventually let
  // the pool exceed maxTenantContexts.
  if (session.holdsSlot) releaseSlot();
}

function tryAcquireSlot() {
  if (activeSlots < Math.max(1, config.browser.maxTenantContexts)) {
    activeSlots += 1;
    return true;
  }
  return false;
}

function releaseSlot() {
  activeSlots = Math.max(0, activeSlots - 1);
  const next = waiters.shift();
  if (next) next();
}

async function waitForSlot() {
  if (tryAcquireSlot()) return;
  await new Promise((resolve) => waiters.push(resolve));
  // The releasing session transfers its slot to this waiter, so the counter
  // is already correct here; incrementing again would leak capacity.
}

async function createSession(tenantId) {
  await waitForSlot();
  const dir = profileDirFor(tenantId);
  fs.mkdirSync(dir, { recursive: true });

  let context;
  try {
    context = await chromium.launchPersistentContext(dir, {
      headless: config.browser.headless,
      viewport: {
        width: config.browser.viewportWidth,
        height: config.browser.viewportHeight,
      },
      args: [
        '--disable-blink-features=AutomationControlled',
        '--no-sandbox',
        '--disable-dev-shm-usage',
      ],
      timeout: config.browser.launchTimeoutMs,
    });
  } catch (err) {
    releaseSlot();
    throw err;
  }

  const page = context.pages()[0] || (await context.newPage());
  page.setDefaultTimeout(config.browser.actionTimeoutMs);

  const session = {
    tenantId,
    context,
    page,
    active: 0,
    lastUsed: Date.now(),
    idleTimer: null,
    holdsSlot: true,
  };
  sessions.set(tenantId, session);
  return session;
}

/**
 * Run fn against this tenant's page. Rejects rather than falling back to a
 * shared page when no tenant is in scope.
 */
export async function withTenantPage(tenantId, fn) {
  let session = sessions.get(tenantId);
  if (!session) session = await createSession(tenantId);

  // A closed context (crash, manual close) must be rebuilt, not reused.
  if (!session.page || session.page.isClosed()) {
    const fresh = session.context.pages()[0] || (await session.context.newPage());
    fresh.setDefaultTimeout(config.browser.actionTimeoutMs);
    session.page = fresh;
  }

  session.active += 1;
  session.lastUsed = Date.now();
  startSweeper();
  try {
    return await fn(session.page, session.context);
  } finally {
    session.active -= 1;
    session.lastUsed = Date.now();
  }
}

export function getSession(tenantId) {
  return sessions.get(tenantId);
}

export function listSessions() {
  return [...sessions.values()].map((s) => ({
    tenantId: s.tenantId,
    url: s.page?.url?.(),
    active: s.active,
    lastUsed: s.lastUsed,
  }));
}

export async function closeTenant(tenantId) {
  await closeSession(tenantId);
}

export async function closeAll() {
  await Promise.all([...sessions.keys()].map((t) => closeSession(t)));
  if (browser) {
    try {
      await browser.close();
    } catch {}
    browser = null;
  }
  if (sweeper) {
    clearInterval(sweeper);
    sweeper = null;
  }
}

export const __testing = { sessions, profileDirFor, activeSlots: () => activeSlots };
