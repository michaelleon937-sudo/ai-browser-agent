// config/index.js
// Central configuration loaded from environment variables. Validates required
// values for the selected AI_PROVIDER and creates required directories.
// See .env.example for the full list of supported variables.

import fs from 'node:fs';
import path from 'node:path';

function bool(v, def = false) {
  if (v === undefined) return def;
  return ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase());
}

function num(v, def) {
  if (v === undefined || v === '') return def;
  const n = Number(v);
  return Number.isFinite(n) ? n : def;
}

const DATA_DIR = process.env.DATA_DIR || '/data';

export const config = {
  env: process.env.NODE_ENV || 'production',

  dashboard: {
    host: process.env.DASHBOARD_HOST || '0.0.0.0',
    port: num(process.env.PORT || process.env.DASHBOARD_PORT, 8080),
    user: process.env.DASHBOARD_USER || '',
    pass: process.env.DASHBOARD_PASS || '',
  },

  inboundEmail: {
    cloudmailinWebhookAuthSecret: process.env.CLOUDMAILIN_WEBHOOK_AUTH_SECRET || '',
  },

  cloudmailin: {
    outbound: {
      accountId: process.env.CLOUDMAILIN_OUTBOUND_ACCOUNT_ID || '',
      apiToken: process.env.CLOUDMAILIN_OUTBOUND_API_TOKEN || '',
      from: process.env.CLOUDMAILIN_OUTBOUND_FROM || '',
      eventsAuthSecret: process.env.CLOUDMAILIN_OUTBOUND_EVENTS_AUTH_SECRET || '',
      apiBaseUrl: process.env.CLOUDMAILIN_API_BASE_URL || 'https://api.cloudmailin.com/api/v0.1',
      testMode: bool(process.env.CLOUDMAILIN_OUTBOUND_TEST_MODE, false),
    },
  },

  control: {
    token: process.env.CONTROL_TOKEN || '',
    maxRepairAttempts: num(process.env.MAX_REPAIR_ATTEMPTS, 3),
    github: {
      token: process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '',
      owner: process.env.GITHUB_OWNER || 'michaelleon937-sudo',
      repo: process.env.GITHUB_REPO || 'ai-browser-agent',
      defaultBranch: process.env.GITHUB_DEFAULT_BRANCH || 'master',
    },
    render: {
      apiKey: process.env.RENDER_API_KEY || '',
      stagingServiceId: process.env.RENDER_STAGING_SERVICE_ID || '',
      productionServiceId: process.env.RENDER_PRODUCTION_SERVICE_ID || '',
    },
    browserAllowlist: (process.env.CONTROL_BROWSER_ALLOWLIST || 'example.com,github.com,wikipedia.org,tavily.com')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  },

  agent: {
    maxSteps: num(process.env.AGENT_MAX_STEPS, 40),
    stepTimeoutMs: num(process.env.AGENT_STEP_TIMEOUT_MS, 30_000),
    totalTimeoutMs: num(process.env.AGENT_TOTAL_TIMEOUT_MS, 10 * 60 * 1000),
    maxRetriesPerStep: num(process.env.AGENT_MAX_RETRIES_PER_STEP, 2),
    maxRetriesTotal: num(process.env.AGENT_MAX_RETRIES_TOTAL, 8),
    humanApprovalRequired: bool(process.env.HUMAN_APPROVAL_REQUIRED, true),
  },

  ai: {
    provider: process.env.AI_PROVIDER || (String(process.env.NODE_ENV || 'production').toLowerCase() === 'test' ? 'stub' : 'cloudflare'),
    cloudflare: {
      accountId: process.env.CF_ACCOUNT_ID || '',
      apiToken: process.env.CF_API_TOKEN || '',
      model: process.env.CF_MODEL || '@cf/meta/llama-3.1-8b-instruct',
    },
    openai: {
      apiKey: process.env.OPENAI_API_KEY || '',
      baseURL: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
      model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    },
  },

  browser: {
    headless: bool(process.env.BROWSER_HEADLESS, true),
    userDataDir: process.env.BROWSER_USER_DATA_DIR || path.join(DATA_DIR, 'browser-profile'),
    screenshotDir: process.env.SCREENSHOT_DIR || path.join(DATA_DIR, 'screenshots'),
    viewportWidth: num(process.env.BROWSER_VIEWPORT_WIDTH, 1366),
    viewportHeight: num(process.env.BROWSER_VIEWPORT_HEIGHT, 900),
    launchTimeoutMs: num(process.env.BROWSER_LAUNCH_TIMEOUT_MS, 30_000),
    navigationTimeoutMs: num(process.env.BROWSER_NAVIGATION_TIMEOUT_MS, 30_000),
    actionTimeoutMs: num(process.env.BROWSER_ACTION_TIMEOUT_MS, 15_000),
    // When true, each tenant gets its own browser profile directory and
    // context, so cookies, localStorage and sessions never cross tenants.
    // Set BROWSER_TENANT_ISOLATION=0 only for single-tenant installs.
    tenantIsolation: bool(process.env.BROWSER_TENANT_ISOLATION, true),
    // Upper bound on simultaneously open tenant contexts. Extra tenants queue
    // rather than each launching an unbounded Chromium process.
    maxTenantContexts: num(process.env.BROWSER_MAX_TENANT_CONTEXTS, 4),
    // Idle tenant contexts are closed after this long to release memory.
    contextIdleTimeoutMs: num(process.env.BROWSER_CONTEXT_IDLE_TIMEOUT_MS, 5 * 60_000),
  },

  database: {
    path: process.env.DATABASE_PATH || path.join(DATA_DIR, 'agent.db'),
  },

  storage: {
    websiteSamplesDir: process.env.WEBSITE_SAMPLES_DIR || path.join(DATA_DIR, 'website-samples'),
  },

  workspace: {
    root: path.resolve(process.env.WORKSPACE_ROOT || path.join(DATA_DIR, 'workspaces')),
    maxFileBytes: num(process.env.WORKSPACE_MAX_FILE_BYTES, 256 * 1024),
    maxFiles: num(process.env.WORKSPACE_MAX_FILES, 500),
    maxSearchResults: num(process.env.WORKSPACE_MAX_SEARCH_RESULTS, 50),
    checkTimeoutMs: num(process.env.WORKSPACE_CHECK_TIMEOUT_MS, 120_000),
    sandboxMode: String(process.env.WORKSPACE_SANDBOX_MODE || 'disabled').toLowerCase(),
    dockerImage: process.env.WORKSPACE_DOCKER_IMAGE || 'node:20-alpine',
  },

  scheduler: {
    tickMs: num(process.env.SCHEDULER_TICK_MS, 15_000),
    defaultTimezone: process.env.SCHEDULER_DEFAULT_TZ || 'UTC',
  },

  search: {
    provider: (process.env.SEARCH_PROVIDER || 'none').toLowerCase(),
    tavily: { apiKey: process.env.TAVILY_API_KEY || '' },
  },

  notifications: {
    webhookUrl: process.env.NOTIFY_WEBHOOK_URL || '',
    smtp: {
      host: process.env.SMTP_HOST || '',
      port: num(process.env.SMTP_PORT, 587),
      secure: bool(process.env.SMTP_SECURE, false),
      user: process.env.SMTP_USER || '',
      pass: process.env.SMTP_PASS || '',
    },
    email: {
      from: process.env.NOTIFY_EMAIL_FROM || '',
      to: process.env.NOTIFY_EMAIL_TO || '',
    },
  },
};

export function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(config.browser.userDataDir, { recursive: true });
  fs.mkdirSync(config.browser.screenshotDir, { recursive: true });
  fs.mkdirSync(path.dirname(config.database.path), { recursive: true });
  fs.mkdirSync(config.storage.websiteSamplesDir, { recursive: true });
  fs.mkdirSync(config.workspace.root, { recursive: true, mode: 0o700 });
}

export function validate() {
  const problems = [];
  if (config.ai.provider === 'cloudflare') {
    if (!config.ai.cloudflare.accountId) problems.push('CF_ACCOUNT_ID is required when AI_PROVIDER=cloudflare');
    if (!config.ai.cloudflare.apiToken) problems.push('CF_API_TOKEN is required when AI_PROVIDER=cloudflare');
  }
  if (config.ai.provider === 'openai-compatible') {
    if (!config.ai.openai.apiKey) problems.push('OPENAI_API_KEY is required when AI_PROVIDER=openai-compatible');
  }
  if (!['disabled', 'docker'].includes(config.workspace.sandboxMode)) {
    problems.push('WORKSPACE_SANDBOX_MODE must be disabled or docker');
  }
  if (!Number.isInteger(config.workspace.maxFileBytes) || config.workspace.maxFileBytes < 1024 || config.workspace.maxFileBytes > 1024 * 1024) {
    problems.push('WORKSPACE_MAX_FILE_BYTES must be between 1024 and 1048576');
  }
  if (!Number.isInteger(config.workspace.checkTimeoutMs) || config.workspace.checkTimeoutMs < 1000 || config.workspace.checkTimeoutMs > 300000) {
    problems.push('WORKSPACE_CHECK_TIMEOUT_MS must be between 1000 and 300000');
  }
  if (!Number.isInteger(config.workspace.maxFiles) || config.workspace.maxFiles < 1 || config.workspace.maxFiles > 2000) {
    problems.push('WORKSPACE_MAX_FILES must be between 1 and 2000');
  }
  if (!Number.isInteger(config.workspace.maxSearchResults) || config.workspace.maxSearchResults < 1 || config.workspace.maxSearchResults > 50) {
    problems.push('WORKSPACE_MAX_SEARCH_RESULTS must be between 1 and 50');
  }
  const stubAllowed = String(config.env || 'production').toLowerCase() === 'test' ||
    (String(config.env || 'production').toLowerCase() !== 'production' && process.env.AI_ALLOW_STUB === 'true');
  if (config.ai.provider === 'stub' && !stubAllowed) {
    problems.push('AI_PROVIDER=stub is only allowed in NODE_ENV=test or with AI_ALLOW_STUB=true outside production');
  }
  if (!['stub', 'cloudflare', 'openai-compatible'].includes(config.ai.provider)) {
    problems.push(`Unknown AI_PROVIDER "${config.ai.provider}"`);
  }
  const searchProvider = (config.search?.provider || 'none').toLowerCase();
  if (searchProvider && searchProvider !== 'none' && searchProvider !== 'tavily') {
    problems.push(`Unknown SEARCH_PROVIDER "${config.search.provider}" (supported: none, tavily)`);
  }
  if (searchProvider === 'tavily' && !config.search?.tavily?.apiKey) {
    problems.push('TAVILY_API_KEY is required when SEARCH_PROVIDER=tavily');
  }
  return problems;
}

const SECRET_KEY_PATTERN = /token|key|password|pass|secret|cookie|authorization/i;
export function redact(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(redact);
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = SECRET_KEY_PATTERN.test(k) ? '[REDACTED]' : redact(v);
  }
  return out;
}
