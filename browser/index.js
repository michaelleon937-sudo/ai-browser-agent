// browser/index.js
// Thin wrapper around Playwright's Chromium, providing a stable, agent-facing
// API.
//
// Session ownership is decided per call:
//   - Inside a task scope, work runs against that task's own persistent
//     context; otherwise an isolated tenant default context is used. Cookies
//     and storage cannot cross task or tenant profile directories.
//   - Outside any tenant scope, the legacy single shared context is used, so
//     single-tenant installs and existing callers keep working unchanged.
//   - With BROWSER_TENANT_ISOLATION=0 the legacy shared context is always used.
//
// The tenant-aware path never falls back to the shared context. A call that
// carries a tenant must be served by that tenant's session or fail.

import { chromium } from 'playwright';
import path from 'node:path';
import fs from 'node:fs';
import { config } from '../config/index.js';
import { currentTenantId, currentTaskId, withTenant, withTask, requireTenantId } from './tenant-context.js';
import { withTenantPage, listSessions, closeAll as closeAllTenantSessions } from './session-registry.js';
import { checkBrowserRequest } from '../control/policy.js';


let browserInstance = null;
let contextInstance = null;
let pageInstance = null;
let launching = null;
const guardedPages = new WeakSet();

/** Install once per page, before navigation, to guard redirects and requests. */
export async function installRequestGuard(page, { validateRequest = checkBrowserRequest } = {}) {
  if (!page || typeof page.route !== 'function' || guardedPages.has(page)) return;
  await page.route('**/*', async (route) => {
    const request = route.request();
    const requestUrl = request.url();
    if (/^(?:about:blank|data:|blob:)/i.test(requestUrl)) return route.continue();
    const isNavigationRequest = typeof request.isNavigationRequest === 'function' && request.isNavigationRequest();
    const decision = await validateRequest(requestUrl, { requireAllowlist: isNavigationRequest });
    if (!decision.allow) return route.abort('blockedbyclient');
    return route.continue();
  });
  guardedPages.add(page);
}


async function ensureLaunched() {
  if (pageInstance && !pageInstance.isClosed()) {
    await installRequestGuard(pageInstance);
    return pageInstance;
  }
  if (launching) return launching;


  launching = (async () => {
    fs.mkdirSync(config.browser.userDataDir, { recursive: true });


    if (browserInstance) {
      try { await browserInstance.close(); } catch {}
    }


    contextInstance = await chromium.launchPersistentContext(config.browser.userDataDir, {
      headless: config.browser.headless,
      viewport: { width: config.browser.viewportWidth, height: config.browser.viewportHeight },
      args: [
        '--disable-blink-features=AutomationControlled',
        '--no-sandbox',
        '--disable-dev-shm-usage',
      ],
      timeout: config.browser.launchTimeoutMs,
    });
    browserInstance = contextInstance.browser();
    pageInstance = contextInstance.pages()[0] || (await contextInstance.newPage());
    pageInstance.setDefaultTimeout(config.browser.actionTimeoutMs);
    await installRequestGuard(pageInstance);


    contextInstance.on('close', () => {
      pageInstance = null;
      contextInstance = null;
      browserInstance = null;
    });


    return pageInstance;
  })();


  try {
    return await launching;
  } finally {
    launching = null;
  }
}


/** True for task-scoped work or tenant-scoped work when isolation is enabled. */
function tenantScoped() {
  return Boolean(currentTenantId()) && (config.browser.tenantIsolation || Boolean(currentTaskId()));
}


function resolveTarget(page, target) {
  if (/^e\d+$/.test(String(target || ''))) {
    return page.locator(`[data-agent-ref="${target}"]`);
  }
  return page.locator(target);
}

/**
 * Fail fast when a data-agent-ref is missing from the current DOM.
 * Refs are only valid after browser_snapshot on the current page; navigation
 * or DOM changes invalidate them. CSS selectors are left to Playwright waits.
 */
async function ensureTargetPresent(page, target) {
  const t = String(target || '');
  if (!t) throw new Error('Stale or missing target: empty target');
  if (/^e\d+$/.test(t)) {
    const count = await page.locator(`[data-agent-ref="${t}"]`).count();
    if (count === 0) {
      throw new Error(
        `Stale or missing ref "${t}". No element has data-agent-ref="${t}" on the current page. ` +
        'Call browser_snapshot to obtain current element refs, then use one of those refs. ' +
        'Do not reuse refs from a previous page.',
      );
    }
  }
}


async function withPage(fn) {
  if (tenantScoped()) {
    return withTenantPage(currentTenantId(), async (page) => {
      await installRequestGuard(page);
      return fn(page);
    }, { taskId: currentTaskId() });
  }
  const page = await ensureLaunched();
  await installRequestGuard(page);
  return fn(page);
}

/** Run fn with this tenant's context, for operations that need the context. */
async function withContext(fn) {
  if (tenantScoped()) {
    return withTenantPage(currentTenantId(), (_page, context) => fn(context), { taskId: currentTaskId() });
  }
  await ensureLaunched();
  return fn(contextInstance);
}


const api = {
  async navigate(url, { waitUntil = 'load', timeoutMs } = {}) {
    return withPage(async (page) => {
      await page.goto(url, { waitUntil, timeout: timeoutMs || config.browser.navigationTimeoutMs });
      return api.getPageInfo();
    });
  },


  async snapshot({ includeBoxes = false } = {}) {
    return withPage(async (page) => {
      const nodes = await page.evaluate((includeBoxes) => {
        const SEL = 'a,button,input,select,textarea,[role],[onclick],[tabindex]';
        const els = Array.from(document.querySelectorAll(SEL)).slice(0, 400);
        return els.map((el, i) => {
          const ref = `e${i}`;
          el.setAttribute('data-agent-ref', ref);
          const rect = includeBoxes ? el.getBoundingClientRect() : null;
          return {
            ref,
            tag: el.tagName.toLowerCase(),
            role: el.getAttribute('role') || undefined,
            name: (el.getAttribute('aria-label') || el.innerText || el.value || el.getAttribute('placeholder') || '').trim().slice(0, 80),
            type: el.getAttribute('type') || undefined,
            href: el.getAttribute('href') || undefined,
            disabled: el.disabled || undefined,
            box: rect ? { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) } : undefined,
          };
        });
      }, includeBoxes);
      return { url: page.url(), title: await page.title(), elements: nodes };
    });
  },


  async click(target, { description, doubleClick = false, button = 'left' } = {}) {
    return withPage(async (page) => {
      await ensureTargetPresent(page, target);
      const loc = resolveTarget(page, target);
      if (doubleClick) await loc.dblclick({ button });
      else await loc.click({ button });
      try {
        return await api.getPageInfo();
      } catch (error) {
        // A successful link click may destroy the old execution context while
        // Chromium navigates. The click itself has already completed; report
        // navigation as success instead of converting it into an action error.
        const message = String(error?.message || error || '');
        if (/execution context was destroyed|most likely because of a navigation|target closed/i.test(message)) {
          return { ok: true, navigated: true, url: page.url() };
        }
        throw error;
      }
    });
  },


  async hover(target) {
    return withPage(async (page) => {
      await ensureTargetPresent(page, target);
      await resolveTarget(page, target).hover();
      return { ok: true };
    });
  },


  async type(target, text, { delayMs = 20 } = {}) {
    return withPage(async (page) => {
      await ensureTargetPresent(page, target);
      await resolveTarget(page, target).type(text, { delay: delayMs });
      return { ok: true };
    });
  },


  async fill(target, value) {
    return withPage(async (page) => {
      await ensureTargetPresent(page, target);
      await resolveTarget(page, target).fill(value);
      return { ok: true };
    });
  },


  async selectOption(target, value) {
    return withPage(async (page) => {
      await ensureTargetPresent(page, target);
      await resolveTarget(page, target).selectOption(value);
      return { ok: true };
    });
  },


  async press(key, { target } = {}) {
    return withPage(async (page) => {
      if (target) {
        await ensureTargetPresent(page, target);
        await resolveTarget(page, target).press(key);
      } else {
        await page.keyboard.press(key);
      }
      return { ok: true };
    });
  },


  async uploadFile(target, paths) {
    return withPage(async (page) => {
      await resolveTarget(page, target).setInputFiles(paths);
      return { ok: true };
    });
  },


  async drag(startTarget, endTarget) {
    return withPage(async (page) => {
      const start = resolveTarget(page, startTarget);
      const end = resolveTarget(page, endTarget);
      await start.dragTo(end);
      return { ok: true };
    });
  },


  async evaluate(fnString) {
    return withPage(async (page) => {
      const source = String(fnString || '').trim();
      if (!source) throw new Error('browser_evaluate requires a non-empty string `fn`');

      // Evaluate only in the browser page context. Running the source through
      // Node's Function constructor first breaks browser globals such as
      // document and window.
      const isReturnBody = /^return\b/.test(source);

      return page.evaluate(
        ({ source: pageSource, returnBody }) => {
          // Execute the supplied source inside the browser page context so
          // browser globals such as document and window are available.
          const fn = returnBody
            ? new Function(pageSource)
            : new Function(`return (${pageSource})`);
          return fn();
        },
        { source, returnBody: isReturnBody }
      );
    });
  },


  async getText(target) {
    return withPage(async (page) => {
      const text = await resolveTarget(page, target).innerText();
      return { text };
    });
  },


  async getPageInfo() {
    return withPage(async (page) => {
      const visibleText = await page.evaluate(() => (document.body?.innerText || '').slice(0, 8000));
      return { url: page.url(), title: await page.title(), visibleText };
    });
  },


  async screenshot({ fullPage = false } = {}) {
    return withPage(async (page) => {
      const buf = await page.screenshot({ fullPage });
      return { pngBase64: buf.toString('base64') };
    });
  },


  async tabs() {
    return withContext((context) => {
      if (!context) return { tabs: [] };
      const pages = context.pages();
      return { tabs: pages.map((p, i) => ({ index: i, url: p.url() })) };
    });
  },


  async newTab(url) {
    const context = await withContext((c) => c);
    if (!context) return { tabs: [] };
    const page = await context.newPage();
    await installRequestGuard(page);
    // Track the newest tab as the active page for this scope only.
    if (tenantScoped()) {
      const { getSession } = await import('./session-registry.js');
      const session = getSession(currentTenantId(), currentTaskId());
      if (session) session.page = page;
    } else {
      pageInstance = page;
    }
    if (url) await page.goto(url, { waitUntil: 'load', timeout: config.browser.navigationTimeoutMs });
    return api.getPageInfo();
  },


  async closeTab(index) {
    return withContext(async (context) => {
      if (!context) return { ok: false };
      const pages = context.pages();
      const target = typeof index === 'number' ? pages[index] : pages[pages.length - 1];
      if (target) await target.close();
      const remaining = context.pages()[0] || null;
      if (tenantScoped()) {
        const { getSession } = await import('./session-registry.js');
        const session = getSession(currentTenantId(), currentTaskId());
        if (session) session.page = remaining;
      } else {
        pageInstance = remaining;
      }
      return { ok: true };
    });
  },


  async waitFor(target, { state = 'visible', timeoutMs } = {}) {
    return withPage(async (page) => {
      if (/^e\d+$/.test(String(target || ''))) {
        await ensureTargetPresent(page, target);
      }
      await resolveTarget(page, target).waitFor({ state, timeout: timeoutMs || config.browser.actionTimeoutMs });
      return { ok: true };
    });
  },


  async waitForText(text, { timeoutMs } = {}) {
    return withPage(async (page) => {
      await page.waitForFunction(
        (t) => document.body && document.body.innerText.includes(t),
        text,
        { timeout: timeoutMs || config.browser.actionTimeoutMs },
      );
      return { ok: true };
    });
  },


  async waitMs(ms) {
    await new Promise((r) => setTimeout(r, ms));
    return { ok: true };
  },


  async close() {
    // Close only the caller's own scope. A tenant closing its session must not
    // tear down other tenants' browsers.
    if (tenantScoped()) {
      const { closeTask, closeTenant } = await import('./session-registry.js');
      const taskId = currentTaskId();
      if (taskId) await closeTask(currentTenantId(), taskId);
      else await closeTenant(currentTenantId());
      return;
    }
    if (currentTenantId()) {
      const { closeTenant } = await import('./session-registry.js');
      await closeTenant(currentTenantId());
    } else {
      await closeAllTenantSessions();
    }
    try { if (contextInstance) await contextInstance.close(); } catch {}
    pageInstance = null;
    contextInstance = null;
    browserInstance = null;
  },

  /** Tenant-scoped helpers. Not tool endpoints; used by transport and tests. */
  tenant: {
    withTenant,
    requireTenantId,
    currentTenantId,
    currentTaskId,
    withTask,
    listSessions,
  },
};


export { withTenant, withTask, requireTenantId, currentTenantId, currentTaskId, listSessions, closeAllTenantSessions };
export default api;
