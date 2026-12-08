// browser/session-registry.js
// Bounded Playwright persistent-context pool, isolated by tenant AND task/run.
// Each task gets a separate profile directory so cookies, localStorage,
// IndexedDB and authenticated browser state cannot bleed into another task.

import { chromium } from 'playwright';
import path from 'node:path';
import fs from 'node:fs';
import { config } from '../config/index.js';
import { isValidTenantId, isValidTaskId } from './tenant-context.js';

const sessions = new Map(); // composite session key -> session
const creatingSessions = new Map(); // composite session key -> creation record
const waiters = [];
let sweeper = null;
let activeSlots = 0;

function sessionKeyFor(tenantId, taskId) {
  if (!isValidTenantId(tenantId)) throw new Error('A valid tenant id is required for browser sessions.');
  if (taskId != null && !isValidTaskId(taskId)) throw new Error('Invalid task id for browser session.');
  return tenantId + '::' + (taskId || 'default');
}

function profileDirFor(tenantId, taskId) {
  if (!isValidTenantId(tenantId)) throw new Error('A valid tenant id is required for browser profile paths.');
  if (taskId != null && !isValidTaskId(taskId)) throw new Error('Invalid task id for browser profile paths.');
  if (tenantId === 'legacy' && !taskId) return config.browser.userDataDir;
  if (tenantId === 'legacy') return path.join(config.browser.userDataDir, 'tasks', taskId);
  const tenantRoot = path.join(config.browser.userDataDir, 'tenants', tenantId);
  return taskId ? path.join(tenantRoot, 'tasks', taskId) : tenantRoot;
}

function startSweeper() {
  if (sweeper) return;
  sweeper = setInterval(() => {
    const now = Date.now();
    for (const [key, session] of sessions) {
      if (session.active === 0 && now - session.lastUsed > config.browser.contextIdleTimeoutMs) {
        closeSession(key).catch(() => {});
      }
    }
  }, Math.min(config.browser.contextIdleTimeoutMs, 60_000));
  sweeper.unref?.();
}

function releaseSlot() {
  while (waiters.length) {
    const waiter = waiters.shift();
    waiter.creation.waiter = null;
    if (waiter.creation.cancelled) {
      waiter.reject(new Error('Browser session creation cancelled.'));
      continue;
    }
    waiter.creation.holdsSlot = true;
    waiter.resolve();
    return;
  }
  activeSlots = Math.max(0, activeSlots - 1);
}

function tryAcquireSlot() {
  if (activeSlots < Math.max(1, config.browser.maxTenantContexts)) {
    activeSlots += 1;
    return true;
  }
  return false;
}

function releaseCreationSlot(creation) {
  if (!creation.holdsSlot) return;
  creation.holdsSlot = false;
  releaseSlot();
}

async function waitForSlot(creation) {
  if (creation.cancelled) throw new Error('Browser session creation cancelled.');
  if (tryAcquireSlot()) {
    creation.holdsSlot = true;
    return;
  }
  await new Promise((resolve, reject) => {
    const waiter = { creation, resolve, reject };
    creation.waiter = waiter;
    waiters.push(waiter);
  });
  if (creation.cancelled) {
    releaseCreationSlot(creation);
    throw new Error('Browser session creation cancelled.');
  }
}

function cancelPendingCreation(key) {
  const creation = creatingSessions.get(key);
  if (!creation) return null;
  creation.cancelled = true;
  if (creation.waiter) {
    const index = waiters.indexOf(creation.waiter);
    if (index >= 0) waiters.splice(index, 1);
    const waiter = creation.waiter;
    creation.waiter = null;
    waiter.reject(new Error('Browser session creation cancelled.'));
  }
  return creation;
}

async function closeSession(key) {
  const session = sessions.get(key);
  if (!session) return;
  sessions.delete(key);
  clearTimeout(session.idleTimer);
  try {
    await session.context.close();
  } catch {}
  if (session.holdsSlot) {
    session.holdsSlot = false;
    releaseSlot();
  }
}

async function createSession(tenantId, taskId, key, creation) {
  await waitForSlot(creation);
  if (creation.cancelled) {
    releaseCreationSlot(creation);
    throw new Error('Browser session creation cancelled.');
  }

  const dir = profileDirFor(tenantId, taskId);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  try { fs.chmodSync(dir, 0o700); } catch {}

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
    releaseCreationSlot(creation);
    throw err;
  }

  if (creation.cancelled) {
    try { await context.close(); } catch {}
    releaseCreationSlot(creation);
    throw new Error('Browser session creation cancelled.');
  }

  const page = context.pages()[0] || (await context.newPage());
  page.setDefaultTimeout(config.browser.actionTimeoutMs);

  const session = {
    key,
    tenantId,
    taskId: taskId || null,
    context,
    page,
    active: 0,
    lastUsed: Date.now(),
    idleTimer: null,
    holdsSlot: true,
  };
  creation.holdsSlot = false;
  sessions.set(key, session);

  context.on('close', () => {
    const current = sessions.get(key);
    if (current?.context !== context) return;
    sessions.delete(key);
    clearTimeout(current.idleTimer);
    if (current.holdsSlot) {
      current.holdsSlot = false;
      releaseSlot();
    }
  });

  return session;
}

async function getOrCreateSession(tenantId, taskId) {
  const key = sessionKeyFor(tenantId, taskId);
  const existing = sessions.get(key);
  if (existing) return existing;
  const pending = creatingSessions.get(key);
  if (pending) return pending.promise;

  const creation = { cancelled: false, waiter: null, holdsSlot: false, promise: null };
  const promise = createSession(tenantId, taskId, key, creation)
    .finally(() => {
      if (creatingSessions.get(key) === creation) creatingSessions.delete(key);
    });
  creation.promise = promise;
  creatingSessions.set(key, creation);
  return promise;
}

/** Run fn against a tenant's default context or a task-specific context. */
export async function withTenantPage(tenantId, fn, { taskId } = {}) {
  if (typeof fn !== 'function') throw new TypeError('withTenantPage requires a callback');
  const key = sessionKeyFor(tenantId, taskId);
  let session = await getOrCreateSession(tenantId, taskId);

  if (!session.page || session.page.isClosed()) {
    try {
      const fresh = session.context.pages()[0] || (await session.context.newPage());
      fresh.setDefaultTimeout(config.browser.actionTimeoutMs);
      session.page = fresh;
    } catch {
      await closeSession(key);
      session = await getOrCreateSession(tenantId, taskId);
    }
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

export function getSession(tenantId, taskId) {
  return sessions.get(sessionKeyFor(tenantId, taskId));
}

export function listSessions() {
  return [...sessions.values()].map((session) => ({
    tenantId: session.tenantId,
    taskId: session.taskId,
    sessionKey: session.key,
    url: session.page?.url?.(),
    active: session.active,
    lastUsed: session.lastUsed,
  }));
}

export async function closeTask(tenantId, taskId) {
  const key = sessionKeyFor(tenantId, taskId);
  const pending = cancelPendingCreation(key);
  await closeSession(key);
  if (pending?.promise) await pending.promise.catch(() => {});
  await closeSession(key);
}

export async function closeTenant(tenantId) {
  if (!isValidTenantId(tenantId)) throw new Error('A valid tenant id is required to close browser sessions.');
  const prefix = tenantId + '::';
  const pending = [...creatingSessions.keys()]
    .filter((key) => key.startsWith(prefix))
    .map((key) => cancelPendingCreation(key))
    .filter(Boolean);

  await Promise.all([...sessions.entries()]
    .filter(([, session]) => session.tenantId === tenantId)
    .map(([key]) => closeSession(key)));
  await Promise.all(pending.map((creation) => creation.promise?.catch(() => {})));
  await Promise.all([...sessions.entries()]
    .filter(([, session]) => session.tenantId === tenantId)
    .map(([key]) => closeSession(key)));
}

export async function closeAll() {
  const pending = [...creatingSessions.keys()]
    .map((key) => cancelPendingCreation(key))
    .filter(Boolean);

  await Promise.all([...sessions.keys()].map((key) => closeSession(key)));
  await Promise.all(pending.map((creation) => creation.promise?.catch(() => {})));
  await Promise.all([...sessions.keys()].map((key) => closeSession(key)));
  if (sweeper) {
    clearInterval(sweeper);
    sweeper = null;
  }
}

export const __testing = {
  sessions,
  sessionKeyFor,
  profileDirFor,
  activeSlots: () => activeSlots,
  waitingCount: () => waiters.length,
};
