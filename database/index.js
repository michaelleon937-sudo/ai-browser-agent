// database/index.js
// Data access layer on top of better-sqlite3. Each verified tenant receives an
// isolated SQLite file; the existing configured database remains the legacy partition.
// Exposes small, purpose-built repositories rather than a generic ORM so the
// rest of the codebase stays easy to audit.


import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { nanoid } from 'nanoid';
import { config } from '../config/index.js';
import { currentTenantId, isValidTenantId } from '../browser/tenant-context.js';

// Idempotency rows written before tenant scoping existed carry this tenant, so
// a replay of an old key still finds its original row instead of re-executing.
export const LEGACY_TENANT = 'legacy';


const dbByTenant = new Map();

function currentTaskTenantId() {
  return currentTenantId() || LEGACY_TENANT;
}

function databasePathForTenant(tenantId) {
  if (config.database.path === ':memory:' || tenantId === LEGACY_TENANT) {
    return config.database.path;
  }
  return path.join(path.dirname(config.database.path), 'tenants', tenantId, path.basename(config.database.path));
}

function initializeDatabase(db, tenantId) {
  // Rebuild legacy tables before schema.sql creates indexes that depend on
  // tenant_id. Existing shared data remains in the legacy database file.
  migrateTaskTenantScope(db);
  migrateIdempotencyTenantScope(db);

  const schemaPath = fileURLToPath(new URL('./schema.sql', import.meta.url));
  db.exec(fs.readFileSync(schemaPath, 'utf8'));

  const now = new Date().toISOString();
  db.prepare(`
    INSERT OR IGNORE INTO tasks (id, tenant_id, name, goal, status, created_at, updated_at)
    VALUES ('ad-hoc', ?, 'Ad-hoc run', '(ad-hoc — goal supplied at run time)', 'idle', ?, ?)
  `).run(tenantId, now, now);
}

function registerTenantDatabase(tenantId) {
  const registryDb = tenantId === LEGACY_TENANT
    ? dbByTenant.get(LEGACY_TENANT)
    : getDbForTenant(LEGACY_TENANT);
  const now = new Date().toISOString();
  registryDb.prepare(`
    INSERT OR IGNORE INTO tenant_registry (tenant_id, created_at, updated_at)
    VALUES (?, ?, ?)
  `).run(tenantId, now, now);
}

function getDbForTenant(tenantId) {
  if (!isValidTenantId(tenantId)) {
    throw new Error('Invalid tenant identifier for database partition');
  }
  if (dbByTenant.has(tenantId)) return dbByTenant.get(tenantId);

  const databasePath = databasePathForTenant(tenantId);
  if (databasePath !== ':memory:') {
    fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  }
  const connection = new Database(databasePath);
  dbByTenant.set(tenantId, connection);
  try {
    connection.pragma('journal_mode = WAL');
    connection.pragma('foreign_keys = ON');
    initializeDatabase(connection, tenantId);
    registerTenantDatabase(tenantId);
    return connection;
  } catch (error) {
    dbByTenant.delete(tenantId);
    try { connection.close(); } catch {}
    throw error;
  }
}

export function getDb() {
  return getDbForTenant(currentTaskTenantId());
}

export function closeDb() {
  for (const connection of dbByTenant.values()) {
    try { connection.close(); } catch {}
  }
  dbByTenant.clear();
}

export function migrate() {
  const tenantId = currentTaskTenantId();
  const db = getDbForTenant(tenantId);
  initializeDatabase(db, tenantId);
  registerTenantDatabase(tenantId);
  return db;
}

/**
 * Add tenant ownership to scheduled/objective tasks without reassigning legacy
 * rows. Existing tasks remain in the legacy namespace; newly-created tasks are
 * attributed to the verified AsyncLocalStorage tenant.
 */
function migrateTaskTenantScope(db = getDb()) {
  const exists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='tasks'").get();
  if (!exists) return;
  const columns = db.prepare('PRAGMA table_info(tasks)').all();
  if (!columns.some((column) => column.name === 'tenant_id')) {
    db.exec("ALTER TABLE tasks ADD COLUMN tenant_id TEXT NOT NULL DEFAULT 'legacy'");
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_tasks_tenant_next_run ON tasks (tenant_id, next_run_at)');
}

/**
 * Scope idempotency keys per tenant.
 *
 * The original table made idempotency_key globally UNIQUE and every MCP call
 * was attributed to the single hardcoded operator 'mcp-operator'. A key
 * replayed by tenant B therefore collided with tenant A's row: B was either
 * handed A's stored result (cross-tenant read) or rejected as a conflict,
 * depending on the request hash. The key has to be unique per tenant instead.
 *
 * SQLite cannot drop a UNIQUE constraint in place, so the table is rebuilt.
 * Existing rows are preserved and attributed to a legacy tenant, so a replay
 * of a key issued before this change still finds its original row.
 */
function migrateIdempotencyTenantScope(db = getDb()) {
  const exists = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='control_idempotency'")
    .get();
  // Fresh database: schema.sql will create the table with tenant_id already.
  if (!exists) return;

  const columns = db.prepare('PRAGMA table_info(control_idempotency)').all();
  if (columns.some((c) => c.name === 'tenant_id')) return;

  db.exec(`
    BEGIN;
    CREATE TABLE control_idempotency_new (
      id                TEXT PRIMARY KEY,
      tenant_id         TEXT NOT NULL DEFAULT 'legacy',
      idempotency_key   TEXT NOT NULL,
      operator_id       TEXT NOT NULL,
      tool_name         TEXT NOT NULL,
      request_hash      TEXT NOT NULL,
      status            TEXT NOT NULL,
      result            TEXT,
      created_at        TEXT NOT NULL,
      updated_at        TEXT NOT NULL,
      UNIQUE (tenant_id, idempotency_key)
    );
    INSERT INTO control_idempotency_new
      (id, tenant_id, idempotency_key, operator_id, tool_name, request_hash, status, result, created_at, updated_at)
      SELECT id, 'legacy', idempotency_key, operator_id, tool_name, request_hash, status, result, created_at, updated_at
      FROM control_idempotency;
    DROP TABLE control_idempotency;
    ALTER TABLE control_idempotency_new RENAME TO control_idempotency;
    CREATE INDEX IF NOT EXISTS idx_control_idempotency_tool ON control_idempotency (tool_name);
    CREATE INDEX IF NOT EXISTS idx_control_idempotency_tenant ON control_idempotency (tenant_id, idempotency_key);
    COMMIT;
  `);
}


// ── tasks ──────────────────────────────────────────────────────────
export const tasks = {
  create({ name, goal, cronExpression, timezone, metadata }) {
    const id = nanoid(12);
    const now = new Date().toISOString();
    const tenantId = currentTaskTenantId();
    getDb().prepare(`
      INSERT INTO tasks (id, tenant_id, name, goal, cron_expression, timezone, status, metadata_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'idle', ?, ?, ?)
    `).run(id, tenantId, name, goal, cronExpression || null, timezone || null, JSON.stringify(metadata || {}), now, now);
    return tasks.get(id);
  },
  get(id) {
    return getDb().prepare('SELECT * FROM tasks WHERE id = ? AND tenant_id = ?').get(id, currentTaskTenantId());
  },
  list({ limit = 100 } = {}) {
    return getDb().prepare('SELECT * FROM tasks WHERE tenant_id = ? ORDER BY created_at DESC LIMIT ?')
      .all(currentTaskTenantId(), limit);
  },
  listTenantIds() {
    return getDbForTenant(LEGACY_TENANT)
      .prepare('SELECT tenant_id FROM tenant_registry ORDER BY tenant_id')
      .all().map((row) => row.tenant_id);
  },
  update(id, { name, goal, cronExpression, timezone, nextRunAt, metadata } = {}) {
    const current = tasks.get(id);
    if (!current) return null;
    getDb().prepare(`
      UPDATE tasks SET
        name = ?, goal = ?, cron_expression = ?, timezone = ?, next_run_at = ?,
        metadata_json = ?, updated_at = ?
      WHERE id = ? AND tenant_id = ?
    `).run(
      name ?? current.name,
      goal ?? current.goal,
      cronExpression !== undefined ? cronExpression : current.cron_expression,
      timezone !== undefined ? timezone : current.timezone,
      nextRunAt !== undefined ? nextRunAt : current.next_run_at,
      metadata ? JSON.stringify(metadata) : current.metadata_json,
      new Date().toISOString(),
      id,
      currentTaskTenantId(),
    );
    return tasks.get(id);
  },
  setStatus(id, status, extra = {}) {
    const current = tasks.get(id);
    if (!current) return null;
    getDb().prepare(`
      UPDATE tasks SET status = ?, last_run_at = ?, last_status = ?, error_message = ?, updated_at = ?
      WHERE id = ? AND tenant_id = ?
    `).run(
      status,
      extra.lastRunAt ?? current.last_run_at,
      extra.lastStatus ?? current.last_status,
      extra.errorMessage ?? null,
      new Date().toISOString(),
      id,
      currentTaskTenantId(),
    );
    return tasks.get(id);
  },
  setNextRun(id, nextRunAt) {
    getDb().prepare('UPDATE tasks SET next_run_at = ?, updated_at = ? WHERE id = ? AND tenant_id = ?')
      .run(nextRunAt, new Date().toISOString(), id, currentTaskTenantId());
  },
  dueForRun(nowIso) {
    return getDb().prepare(`
      SELECT * FROM tasks
      WHERE tenant_id = ?
        AND cron_expression IS NOT NULL
        AND next_run_at IS NOT NULL
        AND next_run_at <= ?
      ORDER BY next_run_at ASC
    `).all(currentTaskTenantId(), nowIso);
  },
  remove(id) {
    getDb().prepare('DELETE FROM tasks WHERE id = ? AND tenant_id = ?')
      .run(id, currentTaskTenantId());
  },
};


// ── runs ───────────────────────────────────────────────────────────
export const runs = {
  start({ taskId }) {
    const id = nanoid(14);
    const now = new Date().toISOString();
    getDb().prepare(`
      INSERT INTO runs (id, task_id, status, started_at, steps_total, steps_done, retries)
      VALUES (?, ?, 'running', ?, 0, 0, 0)
    `).run(id, taskId, now);
    return runs.get(id);
  },
  get(id) {
    return getDb().prepare('SELECT * FROM runs WHERE id = ?').get(id);
  },
  listForTask(taskId, { limit = 20 } = {}) {
    return getDb().prepare('SELECT * FROM runs WHERE task_id = ? ORDER BY started_at DESC LIMIT ?').all(taskId, limit);
  },
  listRecent({ limit = 50 } = {}) {
    return getDb().prepare('SELECT * FROM runs ORDER BY started_at DESC LIMIT ?').all(limit);
  },
  requestCancel(id) {
    getDb().prepare("UPDATE runs SET status = 'cancelling' WHERE id = ? AND status IN ('running', 'awaiting_approval', 'cancelling')").run(id);
    return runs.get(id);
  },
  finish(id, { status, result, errorMessage }) {
    getDb().prepare(`
      UPDATE runs SET status = ?, finished_at = ?, result_json = ?, error_message = ?
      WHERE id = ?
    `).run(status, new Date().toISOString(), result ? JSON.stringify(result) : null, errorMessage || null, id);
  },
  bumpSteps(id, { total, done, retries }) {
    getDb().prepare('UPDATE runs SET steps_total = ?, steps_done = ?, retries = ? WHERE id = ?')
      .run(total, done, retries, id);
  },
};


// ── steps ──────────────────────────────────────────────────────────
export const steps = {
  create({ runId, seq, action, reasoning }) {
    const id = nanoid(14);
    getDb().prepare(`
      INSERT INTO steps (id, run_id, seq, tool, args_json, reasoning, status)
      VALUES (?, ?, ?, ?, ?, ?, 'pending')
    `).run(id, runId, seq, action.tool, JSON.stringify(action.args || {}), reasoning || null);
    return { id };
  },
  start(id) {
    getDb().prepare("UPDATE steps SET status = 'running', started_at = ? WHERE id = ?")
      .run(new Date().toISOString(), id);
  },
  finish(id, { status, observation, errorMessage }) {
    getDb().prepare(`
      UPDATE steps SET status = ?, finished_at = ?, observation_json = ?, error_message = ?
      WHERE id = ?
    `).run(status, new Date().toISOString(), observation ? JSON.stringify(observation) : null, errorMessage || null, id);
  },
  listForRun(runId) {
    return getDb().prepare('SELECT * FROM steps WHERE run_id = ? ORDER BY seq ASC').all(runId);
  },
};


// ── errors ─────────────────────────────────────────────────────────
export const errors = {
  record({ runId, stepId, level = 'error', message, stack, context }) {
    const id = nanoid(14);
    getDb().prepare(`
      INSERT INTO errors (id, run_id, step_id, level, message, stack, context_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, runId || null, stepId || null, level, message, stack || null, context ? JSON.stringify(context) : null, new Date().toISOString());
    return { id };
  },
  listRecent({ limit = 50 } = {}) {
    return getDb().prepare('SELECT * FROM errors ORDER BY created_at DESC LIMIT ?').all(limit);
  },
};


// ── key/value store (small config / cursor bookkeeping) ─────────────
export const kv = {
  get(key) {
    const row = getDb().prepare('SELECT value FROM kv_store WHERE key = ?').get(key);
    return row ? JSON.parse(row.value) : undefined;
  },
  set(key, value) {
    getDb().prepare(`
      INSERT INTO kv_store (key, value, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
    `).run(key, JSON.stringify(value), new Date().toISOString());
  },
  delete(key) {
    getDb().prepare('DELETE FROM kv_store WHERE key = ?').run(key);
  },
};


// ── sessions (browser cookies/storage snapshots for reuse, metadata only) ──
export const sessions = {
  upsert({ domain, label, metadata }) {
    const id = nanoid(10);
    getDb().prepare(`
      INSERT INTO sessions (id, domain, label, metadata_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(domain, label) DO UPDATE SET metadata_json = excluded.metadata_json, updated_at = excluded.updated_at
    `).run(id, domain, label || 'default', JSON.stringify(metadata || {}), new Date().toISOString(), new Date().toISOString());
  },
  get(domain, label = 'default') {
    return getDb().prepare('SELECT * FROM sessions WHERE domain = ? AND label = ?').get(domain, label);
  },
};


// ── website samples (generated by the Website Engine, Phase 1) ──────
export const websiteSamples = {
  create({ id, taskId, runId, prospectName, status, businessType, location, websiteGoal, style, files, previewPath }) {
    const now = new Date().toISOString();
    getDb().prepare(`
      INSERT INTO website_samples
        (id, task_id, run_id, prospect_name, status, business_type, location, website_goal, style, files_json, preview_path, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      taskId || null,
      runId || null,
      prospectName || null,
      status || 'SPECULATIVE_SAMPLE',
      businessType || null,
      location || null,
      websiteGoal || null,
      style || null,
      JSON.stringify(files || []),
      previewPath || null,
      now,
    );
    return websiteSamples.get(id);
  },
  get(id) {
    return getDb().prepare('SELECT * FROM website_samples WHERE id = ?').get(id);
  },
  list({ limit = 50 } = {}) {
    return getDb().prepare('SELECT * FROM website_samples ORDER BY created_at DESC LIMIT ?').all(limit);
  },
};


// ── prospects (Phase 2 — Real Estate Prospecting) ────────────────────
export const prospects = {
  create({ id, taskId, runId, businessName, websiteUrl, location, contactEmail, contactPhone, socialProfiles, serviceGaps, sourceUrl, notes, status }) {
    const genId = id || nanoid(12);
    const now = new Date().toISOString();
    getDb().prepare(`
      INSERT INTO prospects
        (id, task_id, run_id, business_name, website_url, location, contact_email, contact_phone, social_profiles_json, service_gaps_json, source_url, notes, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      genId,
      taskId || null,
      runId || null,
      businessName || null,
      websiteUrl || null,
      location || null,
      contactEmail || null,
      contactPhone || null,
      JSON.stringify(socialProfiles || []),
      JSON.stringify(serviceGaps || []),
      sourceUrl || null,
      notes || null,
      status || 'NEW',
      now,
      now,
    );
    return prospects.get(genId);
  },
  get(id) {
    return getDb().prepare('SELECT * FROM prospects WHERE id = ?').get(id);
  },
  list({ limit = 50, status } = {}) {
    if (status) {
      return getDb().prepare('SELECT * FROM prospects WHERE status = ? ORDER BY created_at DESC LIMIT ?').all(status, limit);
    }
    return getDb().prepare('SELECT * FROM prospects ORDER BY created_at DESC LIMIT ?').all(limit);
  },
  updateStatus(id, status) {
    const current = prospects.get(id);
    if (!current) throw new Error(`Prospect not found: ${id}`);
    assertProspectStatusTransition(current.status, status);
    getDb().prepare('UPDATE prospects SET status = ?, updated_at = ? WHERE id = ?').run(status, new Date().toISOString(), id);
    return prospects.get(id);
  },
};

// CRM status transitions for prospects (Phase 8 vocabulary reserved in schema).
// Phase 5A never sets CONTACTED — that requires a confirmed send (Phase 5D+).
const PROSPECT_STATUS_TRANSITIONS = {
  NEW: new Set(['NEW', 'ANALYZED', 'SAMPLE_CREATED', 'PROPOSAL_READY', 'AWAITING_APPROVAL']),
  ANALYZED: new Set(['ANALYZED', 'SAMPLE_CREATED', 'PROPOSAL_READY', 'AWAITING_APPROVAL']),
  SAMPLE_CREATED: new Set(['SAMPLE_CREATED', 'PROPOSAL_READY', 'AWAITING_APPROVAL']),
  PROPOSAL_READY: new Set(['PROPOSAL_READY', 'AWAITING_APPROVAL', 'CONTACTED']),
  AWAITING_APPROVAL: new Set(['AWAITING_APPROVAL', 'CONTACTED', 'LOST']),
  CONTACTED: new Set(['CONTACTED', 'REPLIED', 'FOLLOW_UP', 'QUALIFIED', 'WON', 'LOST']),
  REPLIED: new Set(['REPLIED', 'FOLLOW_UP', 'QUALIFIED', 'WON', 'LOST']),
  FOLLOW_UP: new Set(['FOLLOW_UP', 'REPLIED', 'QUALIFIED', 'WON', 'LOST']),
  QUALIFIED: new Set(['QUALIFIED', 'CONTACTED', 'FOLLOW_UP', 'WON', 'CUSTOMER', 'LOST']),
  WON: new Set(['WON', 'CUSTOMER', 'ACTIVE_CLIENT']),
  CUSTOMER: new Set(['CUSTOMER', 'ACTIVE_CLIENT', 'COMPLETED', 'ARCHIVED']),
  ACTIVE_CLIENT: new Set(['ACTIVE_CLIENT', 'COMPLETED', 'ARCHIVED']),
  COMPLETED: new Set(['COMPLETED', 'ARCHIVED', 'ACTIVE_CLIENT']),
  ARCHIVED: new Set(['ARCHIVED']),
  LOST: new Set(['LOST', 'ARCHIVED']),
};

export function assertProspectStatusTransition(from, to) {
  if (from === to) return;
  const allowed = PROSPECT_STATUS_TRANSITIONS[from];
  if (!allowed || !allowed.has(to)) {
    throw new Error(`Invalid prospect status transition: ${from} → ${to}`);
  }
}

/** CONTACTED requires a confirmed external send — never a draft alone. */
export function assertCanMarkCustomer({ explicitAction } = {}) {
  if (!explicitAction) {
    throw new Error('CUSTOMER/WON requires an explicit business action; positive message alone is not sufficient');
  }
}

export function assertCanMarkContacted({ hasConfirmedSend } = {}) {
  if (!hasConfirmedSend) {
    throw new Error('CONTACTED requires a confirmed successful external send; outreach draft alone is not sufficient');
  }
}


// ── opportunities (Phase 3 — Real Estate Opportunity Intelligence) ───
export const opportunities = {
  createOpportunity({ id, prospectId, taskId, runId, score, priority, opportunityType, summary, identifiedProblems, recommendedServices, recommendedActions, recommendedSampleType, recommendedSampleReason, estimatedValue, confidence, status }) {
    const genId = id || nanoid(12);
    const now = new Date().toISOString();
    getDb().prepare(`
      INSERT INTO opportunities
        (id, prospect_id, task_id, run_id, score, priority, opportunity_type, summary, identified_problems_json, recommended_services_json, recommended_actions_json, recommended_sample_type, recommended_sample_reason, estimated_value, confidence, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      genId,
      prospectId,
      taskId || null,
      runId || null,
      score,
      priority,
      opportunityType || null,
      summary || null,
      JSON.stringify(identifiedProblems || []),
      JSON.stringify(recommendedServices || []),
      JSON.stringify(recommendedActions || []),
      recommendedSampleType || null,
      recommendedSampleReason || null,
      estimatedValue || null,
      confidence || null,
      status || 'NEW',
      now,
      now,
    );
    return opportunities.getOpportunity(genId);
  },
  getOpportunity(id) {
    return getDb().prepare('SELECT * FROM opportunities WHERE id = ?').get(id);
  },
  listOpportunities({ limit = 50, status, priority, minScore } = {}) {
    const clauses = [];
    const params = [];
    if (status) { clauses.push('status = ?'); params.push(status); }
    if (priority) { clauses.push('priority = ?'); params.push(priority); }
    if (typeof minScore === 'number') { clauses.push('score >= ?'); params.push(minScore); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    params.push(limit);
    return getDb().prepare(`SELECT * FROM opportunities ${where} ORDER BY score DESC, created_at DESC LIMIT ?`).all(...params);
  },
  updateOpportunity(id, fields = {}) {
    const current = opportunities.getOpportunity(id);
    if (!current) return null;
    const status = fields.status ?? current.status;
    getDb().prepare('UPDATE opportunities SET status = ?, updated_at = ? WHERE id = ?')
      .run(status, new Date().toISOString(), id);
    return opportunities.getOpportunity(id);
  },
  getOpportunitiesForProspect(prospectId, { limit = 20 } = {}) {
    return getDb().prepare('SELECT * FROM opportunities WHERE prospect_id = ? ORDER BY created_at DESC LIMIT ?').all(prospectId, limit);
  },
};


// ── samples (Phase 4 — Sample & Proposal Generation) ─────────────────
export const samples = {
  create({ id, prospectId, opportunityId, taskId, runId, sampleType, contentKind, websiteSampleId, content, previewPath }) {
    if (websiteSampleId) {
      const websiteSample = getDb().prepare('SELECT * FROM website_samples WHERE id = ?').get(websiteSampleId);
      if (!websiteSample) {
        throw new Error(`Website sample not found: ${websiteSampleId}`);
      }
      if ((websiteSample.task_id || null) !== (taskId || null) || (websiteSample.run_id || null) !== (runId || null)) {
        throw new Error(`Website sample ${websiteSampleId} does not belong to the current task/run context`);
      }
      const existingLink = getDb().prepare('SELECT * FROM samples WHERE website_sample_id = ?').get(websiteSampleId);
      if (existingLink && existingLink.opportunity_id !== opportunityId) {
        throw new Error(`Website sample ${websiteSampleId} is already linked to a different opportunity`);
      }
    }

    const genId = id || nanoid(12);
    const now = new Date().toISOString();
    getDb().prepare(`
      INSERT INTO samples
        (id, prospect_id, opportunity_id, task_id, run_id, sample_type, status, content_kind, website_sample_id, concept_content_json, preview_path, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      genId,
      prospectId,
      opportunityId,
      taskId || null,
      runId || null,
      sampleType,
      'DRAFT',
      contentKind,
      websiteSampleId || null,
      content ? JSON.stringify(content) : null,
      previewPath || null,
      now,
      now,
    );
    return samples.get(genId);
  },
  get(id) {
    return getDb().prepare('SELECT * FROM samples WHERE id = ?').get(id);
  },
  list({ limit = 50, status, contentKind, sampleType, opportunityId } = {}) {
    const clauses = [];
    const params = [];
    if (status) { clauses.push('status = ?'); params.push(status); }
    if (contentKind) { clauses.push('content_kind = ?'); params.push(contentKind); }
    if (sampleType) { clauses.push('sample_type = ?'); params.push(sampleType); }
    if (opportunityId) { clauses.push('opportunity_id = ?'); params.push(opportunityId); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    params.push(limit);
    return getDb().prepare(`SELECT * FROM samples ${where} ORDER BY created_at DESC LIMIT ?`).all(...params);
  },
  getForOpportunity(opportunityId, { limit = 20 } = {}) {
    return getDb().prepare('SELECT * FROM samples WHERE opportunity_id = ? ORDER BY created_at DESC LIMIT ?').all(opportunityId, limit);
  },
  markSaved(id) {
    getDb().prepare("UPDATE samples SET status = 'SAVED', updated_at = ? WHERE id = ?").run(new Date().toISOString(), id);
    return samples.get(id);
  },
};


// ── proposals (Phase 4 — Sample & Proposal Generation) ───────────────
export const proposals = {
  create({ id, prospectId, opportunityId, sampleId, taskId, runId, pitch, serviceRecommendation, valueProposition, suggestedPackage, callToAction, assumptions }) {
    const genId = id || nanoid(12);
    const now = new Date().toISOString();
    getDb().prepare(`
      INSERT INTO proposals
        (id, prospect_id, opportunity_id, sample_id, task_id, run_id, status, pitch, service_recommendation, value_proposition, suggested_package, call_to_action, assumptions_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      genId,
      prospectId,
      opportunityId,
      sampleId || null,
      taskId || null,
      runId || null,
      'DRAFT',
      pitch || null,
      serviceRecommendation || null,
      valueProposition || null,
      suggestedPackage || null,
      callToAction || null,
      JSON.stringify(assumptions || []),
      now,
      now,
    );
    return proposals.get(genId);
  },
  get(id) {
    return getDb().prepare('SELECT * FROM proposals WHERE id = ?').get(id);
  },
  list({ limit = 50, status, opportunityId } = {}) {
    const clauses = [];
    const params = [];
    if (status) { clauses.push('status = ?'); params.push(status); }
    if (opportunityId) { clauses.push('opportunity_id = ?'); params.push(opportunityId); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    params.push(limit);
    return getDb().prepare(`SELECT * FROM proposals ${where} ORDER BY created_at DESC LIMIT ?`).all(...params);
  },
  getForOpportunity(opportunityId, { limit = 20 } = {}) {
    return getDb().prepare('SELECT * FROM proposals WHERE opportunity_id = ? ORDER BY created_at DESC LIMIT ?').all(opportunityId, limit);
  },
  markReady(id) {
    getDb().prepare("UPDATE proposals SET status = 'READY', updated_at = ? WHERE id = ?").run(new Date().toISOString(), id);
    return proposals.get(id);
  },
};


// ── Phase 5A outreach (preparation only — no send) ───────────────────
export function assertOutreachOwnership({ prospect, opportunity, proposal, sample, taskId, runId } = {}) {
  if (!prospect) throw new Error('Outreach ownership: prospect is required');
  if (!opportunity) throw new Error('Outreach ownership: opportunity is required');
  if (!proposal) throw new Error('Outreach ownership: proposal is required');

  if (opportunity.prospect_id !== prospect.id) {
    throw new Error('Outreach ownership: opportunity does not belong to prospect');
  }
  if (proposal.opportunity_id !== opportunity.id) {
    throw new Error('Outreach ownership: proposal does not belong to opportunity');
  }
  if (proposal.prospect_id !== prospect.id) {
    throw new Error('Outreach ownership: proposal prospect_id mismatch');
  }
  if (sample) {
    if (sample.opportunity_id !== opportunity.id) {
      throw new Error('Outreach ownership: sample does not belong to opportunity');
    }
    if (sample.prospect_id !== prospect.id) {
      throw new Error('Outreach ownership: sample prospect_id mismatch');
    }
  }

  if (taskId != null || runId != null) {
    const check = (row, label) => {
      if (!row) return;
      if (row.task_id != null && taskId != null && row.task_id !== taskId) {
        throw new Error(`Outreach ownership: ${label} task_id mismatch`);
      }
      if (row.run_id != null && runId != null && row.run_id !== runId) {
        throw new Error(`Outreach ownership: ${label} run_id mismatch`);
      }
    };
    check(prospect, 'prospect');
    check(opportunity, 'opportunity');
    check(proposal, 'proposal');
    check(sample, 'sample');
  }
}

export const outreachMessages = {
  create({
    id, prospectId, opportunityId, proposalId, sampleId, taskId, runId,
    channel, recipient, subject, body, contentHash, status,
  }) {
    const genId = id || nanoid(12);
    const now = new Date().toISOString();
    getDb().prepare(`
      INSERT INTO outreach_messages
        (id, prospect_id, opportunity_id, proposal_id, sample_id, task_id, run_id,
         channel, recipient, subject, body, content_hash, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      genId,
      prospectId,
      opportunityId,
      proposalId,
      sampleId || null,
      taskId || null,
      runId || null,
      channel,
      recipient,
      subject,
      body,
      contentHash,
      status || 'DRAFT',
      now,
      now,
    );
    return outreachMessages.get(genId);
  },
  get(id) {
    return getDb().prepare('SELECT * FROM outreach_messages WHERE id = ?').get(id);
  },
  list({ limit = 50, status, opportunityId, prospectId } = {}) {
    const clauses = [];
    const params = [];
    if (status) { clauses.push('status = ?'); params.push(status); }
    if (opportunityId) { clauses.push('opportunity_id = ?'); params.push(opportunityId); }
    if (prospectId) { clauses.push('prospect_id = ?'); params.push(prospectId); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    params.push(limit);
    return getDb().prepare(`SELECT * FROM outreach_messages ${where} ORDER BY created_at DESC LIMIT ?`).all(...params);
  },
};

export const outreachApprovals = {
  create({ id, outreachMessageId, decision, contentHash, decidedAt, decidedBy }) {
    const genId = id || nanoid(12);
    const now = new Date().toISOString();
    getDb().prepare(`
      INSERT INTO outreach_approvals
        (id, outreach_message_id, decision, content_hash, decided_at, decided_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      genId,
      outreachMessageId,
      decision || null,
      contentHash,
      decidedAt || null,
      decidedBy || null,
      now,
    );
    return outreachApprovals.get(genId);
  },
  get(id) {
    return getDb().prepare('SELECT * FROM outreach_approvals WHERE id = ?').get(id);
  },
  listForMessage(outreachMessageId, { limit = 20 } = {}) {
    return getDb().prepare(
      'SELECT * FROM outreach_approvals WHERE outreach_message_id = ? ORDER BY created_at DESC LIMIT ?',
    ).all(outreachMessageId, limit);
  },
};

export const outreachAttempts = {
  create({ id, outreachMessageId, idempotencyKey, status, providerMessageId, startedAt, finishedAt, errorMessage }) {
    const genId = id || nanoid(12);
    const now = new Date().toISOString();
    getDb().prepare(`
      INSERT INTO outreach_attempts
        (id, outreach_message_id, idempotency_key, status, provider_message_id, started_at, finished_at, error_message, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      genId,
      outreachMessageId,
      idempotencyKey,
      status || 'PENDING',
      providerMessageId || null,
      startedAt || null,
      finishedAt || null,
      errorMessage || null,
      now,
    );
    return outreachAttempts.get(genId);
  },
  get(id) {
    return getDb().prepare('SELECT * FROM outreach_attempts WHERE id = ?').get(id);
  },
  getByIdempotencyKey(key) {
    return getDb().prepare('SELECT * FROM outreach_attempts WHERE idempotency_key = ?').get(key);
  },
  listForMessage(outreachMessageId, { limit = 20 } = {}) {
    return getDb().prepare(
      'SELECT * FROM outreach_attempts WHERE outreach_message_id = ? ORDER BY created_at DESC LIMIT ?',
    ).all(outreachMessageId, limit);
  },
};


// ── notifications log (sent notifications, for audit / dashboard) ───
export const notifications = {
  record({ level, subject, body, channel, ok, errorMessage }) {
    const id = nanoid(12);
    getDb().prepare(`
      INSERT INTO notifications_log (id, level, subject, body, channel, ok, error_message, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, level, subject, body?.slice(0, 4000) || '', channel, ok ? 1 : 0, errorMessage || null, new Date().toISOString());
  },
  listRecent({ limit = 50 } = {}) {
    return getDb().prepare('SELECT * FROM notifications_log ORDER BY created_at DESC LIMIT ?').all(limit);
  },
  listForRun({ runId, limit = 50 } = {}) {
    if (!runId) return [];
    const like = `%${runId}%`;
    return getDb().prepare(
      'SELECT * FROM notifications_log WHERE body LIKE ? OR subject LIKE ? ORDER BY created_at DESC LIMIT ?',
    ).all(like, like, limit);
  },
};

export const operatorAuditLog = {
  append({ operatorId, action, toolName, requestId, idempotencyKey, target, status, details }) {
    const id = nanoid(14);
    const now = new Date().toISOString();
    getDb().prepare(`
      INSERT INTO operator_audit_log
        (id, operator_id, action, tool_name, request_id, idempotency_key, target, status, details, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      operatorId || 'unknown',
      action,
      toolName || null,
      requestId || null,
      idempotencyKey || null,
      target || null,
      status,
      details != null ? JSON.stringify(details) : null,
      now,
    );
    return operatorAuditLog.get(id);
  },
  get(id) {
    return getDb().prepare('SELECT * FROM operator_audit_log WHERE id = ?').get(id);
  },
  listRecent({ limit = 50, toolName } = {}) {
    if (toolName) {
      return getDb().prepare(
        'SELECT * FROM operator_audit_log WHERE tool_name = ? ORDER BY created_at DESC LIMIT ?',
      ).all(toolName, limit);
    }
    return getDb().prepare('SELECT * FROM operator_audit_log ORDER BY created_at DESC LIMIT ?').all(limit);
  },
};

export const controlIdempotency = {
  create({ idempotencyKey, operatorId, toolName, requestHash, status, result, tenantId }) {
    const id = nanoid(14);
    const now = new Date().toISOString();
    getDb().prepare(`
      INSERT INTO control_idempotency
        (id, tenant_id, idempotency_key, operator_id, tool_name, request_hash, status, result, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      tenantId || LEGACY_TENANT,
      idempotencyKey,
      operatorId,
      toolName,
      requestHash,
      status,
      result != null ? JSON.stringify(result) : null,
      now,
      now,
    );
    return controlIdempotency.getByKey(idempotencyKey, tenantId);
  },
  // Scoped lookup: a key resolves only inside the tenant that issued it, so one
  // tenant can never observe another tenant's stored result.
  getByKey(key, tenantId) {
    return getDb()
      .prepare('SELECT * FROM control_idempotency WHERE idempotency_key = ? AND tenant_id = ?')
      .get(key, tenantId || LEGACY_TENANT);
  },
  update(key, { status, result }, tenantId) {
    const current = controlIdempotency.getByKey(key, tenantId);
    if (!current) return null;
    getDb().prepare(`
      UPDATE control_idempotency SET status = ?, result = ?, updated_at = ?
      WHERE idempotency_key = ? AND tenant_id = ?
    `).run(
      status !== undefined ? status : current.status,
      result !== undefined ? JSON.stringify(result) : current.result,
      new Date().toISOString(),
      key,
      tenantId || LEGACY_TENANT,
    );
    return controlIdempotency.getByKey(key, tenantId);
  },
};

export const repairSessions = {
  create({ taskId, initialRunId, currentRunId, maxAttempts, state, failureReason, diagnosis, branchName }) {
    const id = nanoid(14);
    const now = new Date().toISOString();
    getDb().prepare(`
      INSERT INTO repair_sessions
        (id, task_id, initial_run_id, current_run_id, attempt_count, max_attempts, state, failure_reason, diagnosis, branch_name, created_at, updated_at)
      VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      taskId || null,
      initialRunId || null,
      currentRunId || null,
      maxAttempts || 3,
      state || 'STARTED',
      failureReason || null,
      diagnosis || null,
      branchName || null,
      now,
      now,
    );
    return repairSessions.get(id);
  },
  get(id) {
    return getDb().prepare('SELECT * FROM repair_sessions WHERE id = ?').get(id);
  },
  getActiveForTask(taskId) {
    return getDb().prepare(
      `SELECT * FROM repair_sessions WHERE task_id = ? AND state NOT IN ('VERIFIED','STOPPED') ORDER BY created_at DESC LIMIT 1`,
    ).get(taskId) || null;
  },
  update(id, fields = {}) {
    const current = repairSessions.get(id);
    if (!current) return null;
    const map = {
      state: 'state',
      attemptCount: 'attempt_count',
      attempt_count: 'attempt_count',
      currentRunId: 'current_run_id',
      current_run_id: 'current_run_id',
      failureReason: 'failure_reason',
      failure_reason: 'failure_reason',
      diagnosis: 'diagnosis',
      branchName: 'branch_name',
      branch_name: 'branch_name',
    };
    const sets = [];
    const vals = [];
    for (const [k, v] of Object.entries(fields)) {
      const col = map[k];
      if (!col) continue;
      sets.push(`${col} = ?`);
      vals.push(v);
    }
    if (!sets.length) return current;
    sets.push('updated_at = ?');
    vals.push(new Date().toISOString());
    vals.push(id);
    getDb().prepare(`UPDATE repair_sessions SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
    return repairSessions.get(id);
  },
};


// ── Phase 6 outreach write methods (attached after repository objects) ──
outreachMessages.updateStatus = function updateStatus(id, status) {
  const current = outreachMessages.get(id);
  if (!current) throw new Error(`Outreach message not found: ${id}`);
  getDb().prepare(
    'UPDATE outreach_messages SET status = ?, updated_at = ? WHERE id = ?',
  ).run(status, new Date().toISOString(), id);
  return outreachMessages.get(id);
};

outreachAttempts.update = function update(id, { status, providerMessageId, startedAt, finishedAt, errorMessage } = {}) {
  const current = outreachAttempts.get(id);
  if (!current) throw new Error(`Outreach attempt not found: ${id}`);
  getDb().prepare(`
    UPDATE outreach_attempts
    SET status = ?, provider_message_id = ?, started_at = ?, finished_at = ?, error_message = ?
    WHERE id = ?
  `).run(
    status !== undefined ? status : current.status,
    providerMessageId !== undefined ? providerMessageId : current.provider_message_id,
    startedAt !== undefined ? startedAt : current.started_at,
    finishedAt !== undefined ? finishedAt : current.finished_at,
    errorMessage !== undefined ? errorMessage : current.error_message,
    id,
  );
  return outreachAttempts.get(id);
};


// ── Phase 6 CRM — companies, contacts, conversations, inbound messages ──

export const companies = {
  create({ id, name, website, domain, industry, location, notes, metadata } = {}) {
    if (!name) throw new Error('company name is required');
    const genId = id || nanoid(12);
    const now = new Date().toISOString();
    const resolvedDomain = domain || (website ? extractDomain(website) : null);
    getDb().prepare(`
      INSERT INTO companies
        (id, name, website, domain, industry, location, notes, metadata_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(genId, name, website || null, resolvedDomain, industry || null, location || null, notes || null, metadata ? JSON.stringify(metadata) : null, now, now);
    return companies.get(genId);
  },
  get(id) { return getDb().prepare('SELECT * FROM companies WHERE id = ?').get(id); },
  findByDomain(domain) {
    if (!domain) return null;
    return getDb().prepare('SELECT * FROM companies WHERE lower(domain) = lower(?) LIMIT 1').get(domain);
  },
  findByName(name) {
    if (!name) return null;
    return getDb().prepare('SELECT * FROM companies WHERE lower(name) = lower(?) LIMIT 1').get(name);
  },
  list({ limit = 50 } = {}) { return getDb().prepare('SELECT * FROM companies ORDER BY created_at DESC LIMIT ?').all(limit); },
  update(id, fields = {}) {
    const current = companies.get(id);
    if (!current) return null;
    const now = new Date().toISOString();
    getDb().prepare(`UPDATE companies SET name = ?, website = ?, domain = ?, industry = ?, location = ?, notes = ?, metadata_json = ?, updated_at = ? WHERE id = ?`).run(fields.name ?? current.name, fields.website !== undefined ? fields.website : current.website, fields.domain !== undefined ? fields.domain : current.domain, fields.industry !== undefined ? fields.industry : current.industry, fields.location !== undefined ? fields.location : current.location, fields.notes !== undefined ? fields.notes : current.notes, fields.metadata !== undefined ? JSON.stringify(fields.metadata) : current.metadata_json, now, id);
    return companies.get(id);
  },
};

export const contacts = {
  create({ id, companyId, prospectId, name, email, phone, role, externalId, metadata } = {}) {
    const genId = id || nanoid(12);
    const now = new Date().toISOString();
    getDb().prepare(`INSERT INTO contacts (id, company_id, prospect_id, name, email, phone, role, external_id, metadata_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(genId, companyId || null, prospectId || null, name || null, email ? String(email).toLowerCase().trim() : null, phone || null, role || null, externalId || null, metadata ? JSON.stringify(metadata) : null, now, now);
    return contacts.get(genId);
  },
  get(id) { return getDb().prepare('SELECT * FROM contacts WHERE id = ?').get(id); },
  findByEmail(email) {
    if (!email) return null;
    return getDb().prepare('SELECT * FROM contacts WHERE lower(email) = lower(?) LIMIT 1').get(String(email).trim());
  },
  findByExternalId(externalId) {
    if (!externalId) return null;
    return getDb().prepare('SELECT * FROM contacts WHERE external_id = ? LIMIT 1').get(externalId);
  },
  list({ limit = 50, companyId, prospectId } = {}) {
    const clauses = []; const params = [];
    if (companyId) { clauses.push('company_id = ?'); params.push(companyId); }
    if (prospectId) { clauses.push('prospect_id = ?'); params.push(prospectId); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    params.push(limit);
    return getDb().prepare(`SELECT * FROM contacts ${where} ORDER BY created_at DESC LIMIT ?`).all(...params);
  },
  update(id, fields = {}) {
    const current = contacts.get(id);
    if (!current) return null;
    const now = new Date().toISOString();
    getDb().prepare(`UPDATE contacts SET company_id = ?, prospect_id = ?, name = ?, email = ?, phone = ?, role = ?, external_id = ?, metadata_json = ?, updated_at = ? WHERE id = ?`).run(fields.companyId !== undefined ? fields.companyId : current.company_id, fields.prospectId !== undefined ? fields.prospectId : current.prospect_id, fields.name !== undefined ? fields.name : current.name, fields.email !== undefined ? (fields.email ? String(fields.email).toLowerCase().trim() : null) : current.email, fields.phone !== undefined ? fields.phone : current.phone, fields.role !== undefined ? fields.role : current.role, fields.externalId !== undefined ? fields.externalId : current.external_id, fields.metadata !== undefined ? JSON.stringify(fields.metadata) : current.metadata_json, now, id);
    return contacts.get(id);
  },
};

export const conversations = {
  create({ id, companyId, contactId, prospectId, channel, externalThreadId, status, subject, summary } = {}) {
    if (!channel) throw new Error('conversation channel is required');
    const genId = id || nanoid(12);
    const now = new Date().toISOString();
    getDb().prepare(`INSERT INTO conversations (id, company_id, contact_id, prospect_id, channel, external_thread_id, status, subject, summary, last_message_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(genId, companyId || null, contactId || null, prospectId || null, channel, externalThreadId || null, status || 'OPEN', subject || null, summary || null, null, now, now);
    return conversations.get(genId);
  },
  get(id) { return getDb().prepare('SELECT * FROM conversations WHERE id = ?').get(id); },
  findByExternalThread(channel, externalThreadId) {
    if (!channel || !externalThreadId) return null;
    return getDb().prepare('SELECT * FROM conversations WHERE channel = ? AND external_thread_id = ? LIMIT 1').get(channel, externalThreadId);
  },
  list({ limit = 50, status, contactId, companyId, prospectId } = {}) {
    const clauses = []; const params = [];
    if (status) { clauses.push('status = ?'); params.push(status); }
    if (contactId) { clauses.push('contact_id = ?'); params.push(contactId); }
    if (companyId) { clauses.push('company_id = ?'); params.push(companyId); }
    if (prospectId) { clauses.push('prospect_id = ?'); params.push(prospectId); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    params.push(limit);
    return getDb().prepare(`SELECT * FROM conversations ${where} ORDER BY COALESCE(last_message_at, created_at) DESC LIMIT ?`).all(...params);
  },
  update(id, fields = {}) {
    const current = conversations.get(id);
    if (!current) return null;
    const now = new Date().toISOString();
    getDb().prepare(`UPDATE conversations SET company_id = ?, contact_id = ?, prospect_id = ?, status = ?, subject = ?, summary = ?, last_message_at = ?, updated_at = ? WHERE id = ?`).run(fields.companyId !== undefined ? fields.companyId : current.company_id, fields.contactId !== undefined ? fields.contactId : current.contact_id, fields.prospectId !== undefined ? fields.prospectId : current.prospect_id, fields.status !== undefined ? fields.status : current.status, fields.subject !== undefined ? fields.subject : current.subject, fields.summary !== undefined ? fields.summary : current.summary, fields.lastMessageAt !== undefined ? fields.lastMessageAt : current.last_message_at, now, id);
    return conversations.get(id);
  },
};

export const inboundMessages = {
  create({ id, conversationId, companyId, contactId, prospectId, provider, externalMessageId, direction, sender, recipient, subject, body, receivedAt, intent, classification, extractedData, rawMetadata } = {}) {
    if (!conversationId) throw new Error('conversationId is required');
    if (!provider) throw new Error('provider is required');
    const genId = id || nanoid(14);
    const now = new Date().toISOString();
    getDb().prepare(`INSERT INTO inbound_messages (id, conversation_id, company_id, contact_id, prospect_id, provider, external_message_id, direction, sender, recipient, subject, body, received_at, intent, classification, extracted_data_json, raw_metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(genId, conversationId, companyId || null, contactId || null, prospectId || null, provider, externalMessageId || null, direction || 'inbound', sender || null, recipient || null, subject || null, body || null, receivedAt || now, intent || null, classification || null, extractedData ? JSON.stringify(extractedData) : null, rawMetadata ? JSON.stringify(rawMetadata) : null, now);
    return inboundMessages.get(genId);
  },
  get(id) { return getDb().prepare('SELECT * FROM inbound_messages WHERE id = ?').get(id); },
  findByProviderExternalId(provider, externalMessageId) {
    if (!provider || !externalMessageId) return null;
    return getDb().prepare('SELECT * FROM inbound_messages WHERE provider = ? AND external_message_id = ? LIMIT 1').get(provider, externalMessageId);
  },
  list({ limit = 50, conversationId, contactId, prospectId, classification } = {}) {
    const clauses = []; const params = [];
    if (conversationId) { clauses.push('conversation_id = ?'); params.push(conversationId); }
    if (contactId) { clauses.push('contact_id = ?'); params.push(contactId); }
    if (prospectId) { clauses.push('prospect_id = ?'); params.push(prospectId); }
    if (classification) { clauses.push('classification = ?'); params.push(classification); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    params.push(limit);
    return getDb().prepare(`SELECT * FROM inbound_messages ${where} ORDER BY received_at DESC LIMIT ?`).all(...params);
  },
};

function extractDomain(urlOrHost) {
  if (!urlOrHost) return null;
  try {
    const withProto = String(urlOrHost).includes('://') ? urlOrHost : `https://${urlOrHost}`;
    return new URL(withProto).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return String(urlOrHost).replace(/^www\./, '').toLowerCase() || null;
  }
}


export const MEMORY_CONFIDENCE = Object.freeze({ CONFIRMED_BY_CLIENT: 'CONFIRMED_BY_CLIENT', CONFIRMED_BY_SYSTEM: 'CONFIRMED_BY_SYSTEM', INFERRED: 'INFERRED', UNKNOWN: 'UNKNOWN' });
export const clientMemory = {
  create({ id, companyId, contactId, prospectId, key, value, confidence, source, sourceMessageId, notes, expiresAt } = {}) {
    if (!key) throw new Error('memory key is required');
    if (value === undefined || value === null) throw new Error('memory value is required');
    const genId = id || nanoid(12); const now = new Date().toISOString();
    const conf = confidence && MEMORY_CONFIDENCE[confidence] ? confidence : 'INFERRED';
    getDb().prepare(`INSERT INTO client_memory (id, company_id, contact_id, prospect_id, key, value, confidence, source, source_message_id, notes, created_at, updated_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(genId, companyId||null, contactId||null, prospectId||null, key, String(value), conf, source||'system', sourceMessageId||null, notes||null, now, now, expiresAt||null);
    return clientMemory.get(genId);
  },
  get(id) { return getDb().prepare('SELECT * FROM client_memory WHERE id = ?').get(id); },
  list({ companyId, contactId, prospectId, key, limit = 100 } = {}) {
    const clauses = []; const params = [];
    if (companyId) { clauses.push('company_id = ?'); params.push(companyId); }
    if (contactId) { clauses.push('contact_id = ?'); params.push(contactId); }
    if (prospectId) { clauses.push('prospect_id = ?'); params.push(prospectId); }
    if (key) { clauses.push('key = ?'); params.push(key); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''; params.push(limit);
    return getDb().prepare(`SELECT * FROM client_memory ${where} ORDER BY updated_at DESC LIMIT ?`).all(...params);
  },
  findCurrent(scope, key) {
    const rows = clientMemory.list({ ...scope, key, limit: 20 });
    const rank = { CONFIRMED_BY_CLIENT: 3, CONFIRMED_BY_SYSTEM: 2, INFERRED: 1, UNKNOWN: 0 };
    rows.sort((a, b) => (rank[b.confidence]||0) - (rank[a.confidence]||0));
    return rows[0] || null;
  },
  upsertFact({ companyId, contactId, prospectId, key, value, confidence, source, sourceMessageId, notes } = {}) {
    const current = clientMemory.findCurrent({ companyId, contactId, prospectId }, key);
    const conf = confidence && MEMORY_CONFIDENCE[confidence] ? confidence : 'INFERRED';
    if (current && current.value === String(value) && current.confidence === conf) return { entry: current, changed: false };
    if (current && current.confidence === 'CONFIRMED_BY_CLIENT' && conf === 'INFERRED') return { entry: current, changed: false, blocked: true };
    const entry = clientMemory.create({ companyId: companyId || current?.company_id, contactId: contactId || current?.contact_id, prospectId: prospectId || current?.prospect_id, key, value, confidence: conf, source, sourceMessageId, notes: notes || (current ? `supersedes ${current.id}` : null) });
    return { entry, changed: true, previous: current || null };
  },
};
export const conversationInsights = {
  get(conversationId) { return getDb().prepare('SELECT * FROM conversation_insights WHERE conversation_id = ?').get(conversationId); },
  upsert(conversationId, fields = {}) {
    const current = conversationInsights.get(conversationId); const now = new Date().toISOString();
    if (!current) {
      getDb().prepare(`INSERT INTO conversation_insights (conversation_id, message_count, latest_message_id, current_intent, current_classification, summary, facts_json, requested_service, requested_deliverables, deadline, budget, unresolved_questions_json, next_action, next_action_reason, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(conversationId, fields.messageCount??0, fields.latestMessageId||null, fields.currentIntent||null, fields.currentClassification||null, fields.summary||null, fields.facts?JSON.stringify(fields.facts):null, fields.requestedService||null, fields.requestedDeliverables||null, fields.deadline||null, fields.budget||null, fields.unresolvedQuestions?JSON.stringify(fields.unresolvedQuestions):null, fields.nextAction||null, fields.nextActionReason||null, now);
    } else {
      getDb().prepare(`UPDATE conversation_insights SET message_count=?, latest_message_id=?, current_intent=?, current_classification=?, summary=?, facts_json=?, requested_service=?, requested_deliverables=?, deadline=?, budget=?, unresolved_questions_json=?, next_action=?, next_action_reason=?, updated_at=? WHERE conversation_id=?`).run(fields.messageCount??current.message_count, fields.latestMessageId!==undefined?fields.latestMessageId:current.latest_message_id, fields.currentIntent!==undefined?fields.currentIntent:current.current_intent, fields.currentClassification!==undefined?fields.currentClassification:current.current_classification, fields.summary!==undefined?fields.summary:current.summary, fields.facts!==undefined?JSON.stringify(fields.facts):current.facts_json, fields.requestedService!==undefined?fields.requestedService:current.requested_service, fields.requestedDeliverables!==undefined?fields.requestedDeliverables:current.requested_deliverables, fields.deadline!==undefined?fields.deadline:current.deadline, fields.budget!==undefined?fields.budget:current.budget, fields.unresolvedQuestions!==undefined?JSON.stringify(fields.unresolvedQuestions):current.unresolved_questions_json, fields.nextAction!==undefined?fields.nextAction:current.next_action, fields.nextActionReason!==undefined?fields.nextActionReason:current.next_action_reason, now, conversationId);
    }
    return conversationInsights.get(conversationId);
  },
};


// Phase 7 — Invoices, Payments, Projects, Billing
export const INVOICE_STATUSES = Object.freeze(['DRAFT','PENDING_APPROVAL','APPROVED','SENT','PARTIALLY_PAID','PAID','OVERDUE','CANCELLED','VOID']);
const INVOICE_TRANSITIONS = { DRAFT:new Set(['DRAFT','PENDING_APPROVAL','APPROVED','CANCELLED','VOID']), PENDING_APPROVAL:new Set(['PENDING_APPROVAL','APPROVED','CANCELLED','VOID']), APPROVED:new Set(['APPROVED','SENT','CANCELLED','VOID']), SENT:new Set(['SENT','PARTIALLY_PAID','PAID','OVERDUE','CANCELLED']), PARTIALLY_PAID:new Set(['PARTIALLY_PAID','PAID','OVERDUE','CANCELLED']), PAID:new Set(['PAID']), OVERDUE:new Set(['OVERDUE','PARTIALLY_PAID','PAID','CANCELLED']), CANCELLED:new Set(['CANCELLED']), VOID:new Set(['VOID']) };
export function assertInvoiceStatusTransition(from,to){ if(from===to)return; const a=INVOICE_TRANSITIONS[from]; if(!a||!a.has(to)) throw new Error(`Invalid invoice status transition: ${from} → ${to}`); }
export const PAYMENT_STATUSES = Object.freeze(['CREATED','PENDING','PROCESSING','SUCCEEDED','FAILED','CANCELLED','REFUNDED','UNKNOWN']);
const PAYMENT_TRANSITIONS = { CREATED:new Set(['CREATED','PENDING','PROCESSING','FAILED','CANCELLED','UNKNOWN']), PENDING:new Set(['PENDING','PROCESSING','SUCCEEDED','FAILED','CANCELLED','UNKNOWN']), PROCESSING:new Set(['PROCESSING','SUCCEEDED','FAILED','CANCELLED','UNKNOWN']), SUCCEEDED:new Set(['SUCCEEDED','REFUNDED']), FAILED:new Set(['FAILED','PENDING','CANCELLED']), CANCELLED:new Set(['CANCELLED']), REFUNDED:new Set(['REFUNDED']), UNKNOWN:new Set(['UNKNOWN','PENDING','PROCESSING','SUCCEEDED','FAILED','CANCELLED']) };
export function assertPaymentStatusTransition(from,to){ if(from===to)return; const a=PAYMENT_TRANSITIONS[from]; if(!a||!a.has(to)) throw new Error(`Invalid payment status transition: ${from} → ${to}`); }
export const PROJECT_STATUSES = Object.freeze(['NOT_STARTED','READY_TO_START','IN_PROGRESS','IN_REVIEW','REVISION_REQUESTED','APPROVED','DELIVERED','COMPLETED','CANCELLED']);
const PROJECT_TRANSITIONS = { NOT_STARTED:new Set(['NOT_STARTED','READY_TO_START','CANCELLED']), READY_TO_START:new Set(['READY_TO_START','IN_PROGRESS','CANCELLED']), IN_PROGRESS:new Set(['IN_PROGRESS','IN_REVIEW','CANCELLED']), IN_REVIEW:new Set(['IN_REVIEW','REVISION_REQUESTED','APPROVED','CANCELLED']), REVISION_REQUESTED:new Set(['REVISION_REQUESTED','IN_PROGRESS','CANCELLED']), APPROVED:new Set(['APPROVED','DELIVERED','CANCELLED']), DELIVERED:new Set(['DELIVERED','COMPLETED','CANCELLED']), COMPLETED:new Set(['COMPLETED']), CANCELLED:new Set(['CANCELLED']) };
export function assertProjectStatusTransition(from,to){ if(from===to)return; const a=PROJECT_TRANSITIONS[from]; if(!a||!a.has(to)) throw new Error(`Invalid project status transition: ${from} → ${to}`); }
function nextInvoiceNumber(){ const year=new Date().getFullYear(); const db=getDb(); const row=db.prepare('SELECT last_seq FROM invoice_sequences WHERE year = ?').get(year); let seq=1; if(!row) db.prepare('INSERT INTO invoice_sequences (year, last_seq) VALUES (?, ?)').run(year,1); else { seq=row.last_seq+1; db.prepare('UPDATE invoice_sequences SET last_seq = ? WHERE year = ?').run(seq,year);} return `INV-${year}-${String(seq).padStart(6,'0')}`; }
export const invoices = {
  create({ id, clientId, companyId, contactId, prospectId, opportunityId, proposalId, taskId, runId, currency, subtotal, tax, total, status, issueDate, dueDate, description, lineItems, invoiceNumber } = {}) {
    const genId=id||nanoid(12); const now=new Date().toISOString(); const number=invoiceNumber||nextInvoiceNumber(); const st=status||'DRAFT'; if(!INVOICE_STATUSES.includes(st)) throw new Error(`Invalid invoice status: ${st}`);
    getDb().prepare(`INSERT INTO invoices (id, invoice_number, client_id, company_id, contact_id, prospect_id, opportunity_id, proposal_id, task_id, run_id, currency, subtotal, tax, total, status, issue_date, due_date, description, line_items_json, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(genId,number,clientId||null,companyId||null,contactId||null,prospectId||null,opportunityId||null,proposalId||null,taskId||null,runId||null,currency||'USD',Number(subtotal)||0,Number(tax)||0,total!==undefined?Number(total):(Number(subtotal)||0)+(Number(tax)||0),st,issueDate||null,dueDate||null,description||null,lineItems?JSON.stringify(lineItems):null,now,now); return invoices.get(genId);
  },
  get(id){ return getDb().prepare('SELECT * FROM invoices WHERE id = ?').get(id); },
  getByNumber(n){ return getDb().prepare('SELECT * FROM invoices WHERE invoice_number = ?').get(n); },
  list({ limit=50, status, companyId, prospectId, opportunityId }={}){ const c=[],p=[]; if(status){c.push('status = ?');p.push(status);} if(companyId){c.push('company_id = ?');p.push(companyId);} if(prospectId){c.push('prospect_id = ?');p.push(prospectId);} if(opportunityId){c.push('opportunity_id = ?');p.push(opportunityId);} const w=c.length?`WHERE ${c.join(' AND ')}`:''; p.push(limit); return getDb().prepare(`SELECT * FROM invoices ${w} ORDER BY created_at DESC LIMIT ?`).all(...p); },
  updateStatus(id,status){ const cur=invoices.get(id); if(!cur) throw new Error(`Invoice not found: ${id}`); assertInvoiceStatusTransition(cur.status,status); getDb().prepare('UPDATE invoices SET status = ?, updated_at = ? WHERE id = ?').run(status,new Date().toISOString(),id); return invoices.get(id); },
};
export const payments = {
  create({ id, invoiceId, clientId, companyId, provider, providerPaymentId, providerTransactionId, amount, currency, status, paymentMethod, idempotencyKey, metadata } = {}) {
    if(!invoiceId) throw new Error('invoiceId is required'); if(!provider) throw new Error('provider is required'); if(amount===undefined||amount===null) throw new Error('amount is required');
    if(idempotencyKey){ const e=payments.getByIdempotencyKey(idempotencyKey); if(e) return e; }
    if(providerTransactionId){ const e=payments.getByProviderTxn(provider,providerTransactionId); if(e) return e; }
    const genId=id||nanoid(12); const now=new Date().toISOString(); const st=status||'CREATED'; if(!PAYMENT_STATUSES.includes(st)) throw new Error(`Invalid payment status: ${st}`);
    getDb().prepare(`INSERT INTO payments (id, invoice_id, client_id, company_id, provider, provider_payment_id, provider_transaction_id, amount, currency, status, payment_method, idempotency_key, verified_at, metadata_json, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(genId,invoiceId,clientId||null,companyId||null,provider,providerPaymentId||null,providerTransactionId||null,Number(amount),currency||'USD',st,paymentMethod||null,idempotencyKey||null,null,metadata?JSON.stringify(metadata):null,now,now); return payments.get(genId);
  },
  get(id){ return getDb().prepare('SELECT * FROM payments WHERE id = ?').get(id); },
  getByIdempotencyKey(k){ return getDb().prepare('SELECT * FROM payments WHERE idempotency_key = ?').get(k); },
  getByProviderTxn(provider,txnId){ return getDb().prepare('SELECT * FROM payments WHERE provider = ? AND provider_transaction_id = ?').get(provider,txnId); },
  list({ limit=50, status, invoiceId, provider }={}){ const c=[],p=[]; if(status){c.push('status = ?');p.push(status);} if(invoiceId){c.push('invoice_id = ?');p.push(invoiceId);} if(provider){c.push('provider = ?');p.push(provider);} const w=c.length?`WHERE ${c.join(' AND ')}`:''; p.push(limit); return getDb().prepare(`SELECT * FROM payments ${w} ORDER BY created_at DESC LIMIT ?`).all(...p); },
  updateStatus(id,status,{ verifiedAt, providerTransactionId, providerPaymentId }={}){ const cur=payments.get(id); if(!cur) throw new Error(`Payment not found: ${id}`); assertPaymentStatusTransition(cur.status,status); getDb().prepare(`UPDATE payments SET status = ?, verified_at = ?, provider_transaction_id = COALESCE(?, provider_transaction_id), provider_payment_id = COALESCE(?, provider_payment_id), updated_at = ? WHERE id = ?`).run(status,verifiedAt!==undefined?verifiedAt:cur.verified_at,providerTransactionId||null,providerPaymentId||null,new Date().toISOString(),id); return payments.get(id); },
};
export const paymentWebhookEvents = {
  create({ id, provider, eventId, eventType, paymentId, payloadHash } = {}) {
    if(!provider||!eventId) throw new Error('provider and eventId required');
    const existing=paymentWebhookEvents.getByProviderEvent(provider,eventId); if(existing) return { event: existing, duplicate: true };
    const genId=id||nanoid(12); const now=new Date().toISOString();
    getDb().prepare(`INSERT INTO payment_webhook_events (id, provider, event_id, event_type, payment_id, payload_hash, processed, processed_at, created_at) VALUES (?,?,?,?,?,?,0,NULL,?)`).run(genId,provider,eventId,eventType||null,paymentId||null,payloadHash||null,now);
    return { event: paymentWebhookEvents.get(genId), duplicate: false };
  },
  get(id){ return getDb().prepare('SELECT * FROM payment_webhook_events WHERE id = ?').get(id); },
  getByProviderEvent(provider,eventId){ return getDb().prepare('SELECT * FROM payment_webhook_events WHERE provider = ? AND event_id = ?').get(provider,eventId); },
  markProcessed(id){ getDb().prepare('UPDATE payment_webhook_events SET processed = 1, processed_at = ? WHERE id = ?').run(new Date().toISOString(),id); return paymentWebhookEvents.get(id); },
};
export const projects = {
  create({ id, clientId, companyId, contactId, prospectId, opportunityId, proposalId, invoiceId, paymentId, status, projectType, scope, deliverables, deadline, assignedTask } = {}) {
    const genId=id||nanoid(12); const now=new Date().toISOString(); const st=status||'NOT_STARTED'; if(!PROJECT_STATUSES.includes(st)) throw new Error(`Invalid project status: ${st}`);
    getDb().prepare(`INSERT INTO projects (id, client_id, company_id, contact_id, prospect_id, opportunity_id, proposal_id, invoice_id, payment_id, status, project_type, scope, deliverables_json, deadline, assigned_task, created_at, updated_at, completed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL)`).run(genId,clientId||null,companyId||null,contactId||null,prospectId||null,opportunityId||null,proposalId||null,invoiceId||null,paymentId||null,st,projectType||null,scope||null,deliverables?JSON.stringify(deliverables):null,deadline||null,assignedTask||null,now,now); return projects.get(genId);
  },
  get(id){ return getDb().prepare('SELECT * FROM projects WHERE id = ?').get(id); },
  list({ limit=50, status, companyId, invoiceId }={}){ const c=[],p=[]; if(status){c.push('status = ?');p.push(status);} if(companyId){c.push('company_id = ?');p.push(companyId);} if(invoiceId){c.push('invoice_id = ?');p.push(invoiceId);} const w=c.length?`WHERE ${c.join(' AND ')}`:''; p.push(limit); return getDb().prepare(`SELECT * FROM projects ${w} ORDER BY created_at DESC LIMIT ?`).all(...p); },
  updateStatus(id,status){ const cur=projects.get(id); if(!cur) throw new Error(`Project not found: ${id}`); assertProjectStatusTransition(cur.status,status); const completedAt=status==='COMPLETED'?new Date().toISOString():cur.completed_at; getDb().prepare('UPDATE projects SET status = ?, completed_at = ?, updated_at = ? WHERE id = ?').run(status,completedAt,new Date().toISOString(),id); return projects.get(id); },
};
export const billingRecords = {
  create({ id, invoiceId, paymentId, companyId, recordType, amount, currency, description } = {}) {
    if(!recordType) throw new Error('recordType is required');
    const genId=id||nanoid(12); const now=new Date().toISOString();
    getDb().prepare(`INSERT INTO billing_records (id, invoice_id, payment_id, company_id, record_type, amount, currency, description, created_at) VALUES (?,?,?,?,?,?,?,?,?)`).run(genId,invoiceId||null,paymentId||null,companyId||null,recordType,Number(amount)||0,currency||'USD',description||null,now); return billingRecords.get(genId);
  },
  get(id){ return getDb().prepare('SELECT * FROM billing_records WHERE id = ?').get(id); },
  list({ limit=50, invoiceId, companyId }={}){ const c=[],p=[]; if(invoiceId){c.push('invoice_id = ?');p.push(invoiceId);} if(companyId){c.push('company_id = ?');p.push(companyId);} const w=c.length?`WHERE ${c.join(' AND ')}`:''; p.push(limit); return getDb().prepare(`SELECT * FROM billing_records ${w} ORDER BY created_at DESC LIMIT ?`).all(...p); },
};

// Phase 7 BI — re-export relationship/timeline/follow-ups/revenue stores
export {
  RELATIONSHIP_STATE_VALUES,
  relationshipStates,
  clientTimelineEvents,
  followUpRecommendations,
  clientRevenueSnapshots,
} from './bi-store.js';


export { clientDeliveries, clientDeliveryAttempts } from './client-delivery-store.js';


// ── tenant-scoped episodic agent memory ────────────────────────────
function sanitizeAgentMemoryText(value, maxLength = 2000) {
  return String(value ?? '')
    .replace(/(api[_-]?key|token|secret|password)\s*[:=]\s*[^\s,;]+/gi, '$1=[REDACTED]')
    .replace(/Bearer\s+[^\s]+/gi, 'Bearer [REDACTED]')
    .slice(0, maxLength);
}

function parseAgentEpisode(row) {
  if (!row) return null;
  let toolSequence = [];
  let quality = {};
  try { toolSequence = JSON.parse(row.tool_sequence_json || '[]'); } catch {}
  try { quality = JSON.parse(row.quality_json || '{}'); } catch {}
  return {
    id: row.id,
    tenantId: row.tenant_id,
    taskId: row.task_id,
    objective: row.objective,
    objectiveType: row.objective_type,
    status: row.status,
    planner: row.planner,
    toolSequence,
    resultSummary: row.result_summary,
    qualityStatus: row.quality_status,
    quality,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const agentMemory = {
  recordEpisode({ id, taskId, objective, objectiveType, status, planner, toolSequence = [], resultSummary, qualityStatus, quality = {} } = {}) {
    if (!id || !objective) throw new Error('episode id and objective are required');
    if (!status) throw new Error('episode status is required');
    const now = new Date().toISOString();
    const tenantId = currentTaskTenantId();
    const safeTools = [...new Set((Array.isArray(toolSequence) ? toolSequence : [])
      .map((tool) => sanitizeAgentMemoryText(tool, 100)).filter(Boolean))].slice(0, 40);
    const qualitySnapshot = {
      status: sanitizeAgentMemoryText(qualityStatus || quality.status || 'UNKNOWN', 40),
      verifiedStepCount: Math.max(0, Number(quality.verifiedStepCount) || 0),
      expectedStepCount: Math.max(0, Number(quality.expectedStepCount) || 0),
      issueCount: Array.isArray(quality.issues) ? quality.issues.length : Math.max(0, Number(quality.issueCount) || 0),
    };
    getDb().prepare(`
      INSERT INTO agent_episodes
        (id, tenant_id, task_id, objective, objective_type, status, planner, tool_sequence_json, result_summary, quality_status, quality_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        task_id = excluded.task_id,
        objective = excluded.objective,
        objective_type = excluded.objective_type,
        status = excluded.status,
        planner = excluded.planner,
        tool_sequence_json = excluded.tool_sequence_json,
        result_summary = excluded.result_summary,
        quality_status = excluded.quality_status,
        quality_json = excluded.quality_json,
        updated_at = excluded.updated_at
      WHERE agent_episodes.tenant_id = excluded.tenant_id
    `).run(
      String(id), tenantId, taskId || null,
      sanitizeAgentMemoryText(objective, 2000),
      objectiveType ? sanitizeAgentMemoryText(objectiveType, 80) : null,
      sanitizeAgentMemoryText(status, 40),
      planner ? sanitizeAgentMemoryText(planner, 100) : null,
      JSON.stringify(safeTools),
      sanitizeAgentMemoryText(resultSummary, 500),
      qualitySnapshot.status,
      JSON.stringify(qualitySnapshot),
      now, now,
    );
    return this.getEpisode(String(id));
  },

  getEpisode(id) {
    return parseAgentEpisode(getDb().prepare(
      'SELECT * FROM agent_episodes WHERE id = ? AND tenant_id = ?',
    ).get(String(id), currentTaskTenantId()));
  },

  listEpisodes({ objectiveType, status, limit = 100 } = {}) {
    const clauses = ['tenant_id = ?'];
    const params = [currentTaskTenantId()];
    if (objectiveType) { clauses.push('objective_type = ?'); params.push(String(objectiveType)); }
    if (status) { clauses.push('status = ?'); params.push(String(status)); }
    params.push(Math.max(1, Math.min(Number(limit) || 100, 500)));
    return getDb().prepare(
      `SELECT * FROM agent_episodes WHERE ${clauses.join(' AND ')} ORDER BY updated_at DESC LIMIT ?`,
    ).all(...params).map(parseAgentEpisode);
  },

  recallEpisodes({ objective, objectiveType, limit = 5 } = {}) {
    const tokens = new Set((String(objective || '').toLowerCase().match(/[a-z0-9]{3,}/g) || []).slice(0, 40));
    return this.listEpisodes({ limit: 200 }).map((episode) => {
      const priorTokens = new Set((episode.objective.toLowerCase().match(/[a-z0-9]{3,}/g) || []).slice(0, 80));
      let score = objectiveType && episode.objectiveType === objectiveType ? 4 : 0;
      for (const token of tokens) if (priorTokens.has(token)) score += 1;
      if (episode.status === 'COMPLETED') score += 0.5;
      if (episode.qualityStatus === 'PASSED') score += 0.5;
      return { ...episode, relevanceScore: score };
    }).filter((episode) => episode.relevanceScore > 0)
      .sort((a, b) => b.relevanceScore - a.relevanceScore || String(b.updatedAt).localeCompare(String(a.updatedAt)))
      .slice(0, Math.max(1, Math.min(Number(limit) || 5, 20)));
  },
};


function validateAgentMessageIdentity(value, field) {
  const normalized = String(value || '').trim();
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,99}$/.test(normalized)) {
    throw new Error(field + ' must be a valid agent identifier');
  }
  return normalized;
}

function sanitizeAgentMessageValue(value, depth = 0) {
  if (depth > 6) throw new Error('Agent message payload exceeds maximum nesting depth');
  if (value === null || typeof value === 'boolean' || typeof value === 'number') return value;
  if (typeof value === 'string') return sanitizeAgentMemoryText(value, 4000);
  if (Array.isArray(value)) {
    if (value.length > 100) throw new Error('Agent message arrays are limited to 100 items');
    return value.map((item) => sanitizeAgentMessageValue(item, depth + 1));
  }
  if (typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) {
    throw new Error('Agent message payload must contain only JSON values');
  }
  const entries = Object.entries(value);
  if (entries.length > 100) throw new Error('Agent message objects are limited to 100 keys');
  const result = {};
  for (const [key, child] of entries) {
    if (/password|secret|token|api[_-]?key|authorization|cookie/i.test(key)) {
      result[key] = '[REDACTED]';
    } else {
      result[key] = sanitizeAgentMessageValue(child, depth + 1);
    }
  }
  return result;
}

function parseAgentMessage(row) {
  if (!row) return null;
  let payload = {};
  try { payload = JSON.parse(row.payload_json || '{}'); } catch {}
  return {
    id: row.id,
    senderAgentId: row.sender_agent_id,
    recipientAgentId: row.recipient_agent_id,
    messageType: row.message_type,
    subject: row.subject,
    payload,
    status: row.status,
    correlationId: row.correlation_id,
    createdAt: row.created_at,
    acknowledgedAt: row.acknowledged_at,
  };
}

export const agentMessages = {
  sendMessage({
    senderAgentId,
    recipientAgentId,
    messageType = 'task.update',
    subject = '',
    payload = {},
    correlationId = null,
    idempotencyKey,
  } = {}) {
    const sender = validateAgentMessageIdentity(senderAgentId, 'senderAgentId');
    const recipient = validateAgentMessageIdentity(recipientAgentId, 'recipientAgentId');
    if (sender === recipient) throw new Error('Agent messages cannot target the sending agent');
    const type = String(messageType || '').trim().toLowerCase();
    if (!/^[a-z][a-z0-9._-]{0,63}$/.test(type)) throw new Error('messageType is invalid');
    const safeSubject = sanitizeAgentMemoryText(subject, 200).trim();
    if (!payload || Array.isArray(payload) || typeof payload !== 'object' || Object.getPrototypeOf(payload) !== Object.prototype) {
      throw new Error('Agent message payload must be a JSON object');
    }
    let rawPayloadJson;
    try { rawPayloadJson = JSON.stringify(payload); } catch {
      throw new Error('Agent message payload must contain only JSON values');
    }
    if (typeof rawPayloadJson !== 'string' || Buffer.byteLength(rawPayloadJson, 'utf8') > 32768) {
      throw new Error('Agent message payload exceeds 32 KB');
    }
    const safePayload = sanitizeAgentMessageValue(payload);
    const payloadJson = JSON.stringify(safePayload);
    if (Buffer.byteLength(payloadJson, 'utf8') > 32768) throw new Error('Agent message payload exceeds 32 KB');
    const key = String(idempotencyKey || nanoid(24)).trim();
    if (key.length < 8 || key.length > 160) throw new Error('idempotencyKey must be 8-160 characters');
    const correlation = correlationId ? sanitizeAgentMemoryText(correlationId, 120) : null;
    const db = getDb();
    const existing = db.prepare('SELECT * FROM agent_messages WHERE idempotency_key = ?').get(key);
    if (existing) {
      const same = existing.sender_agent_id === sender &&
        existing.recipient_agent_id === recipient &&
        existing.message_type === type &&
        existing.payload_json === payloadJson &&
        existing.subject === (safeSubject || null) &&
        existing.correlation_id === correlation;
      if (!same) throw new Error('Idempotency key was already used for a different agent message');
      return parseAgentMessage(existing);
    }
    const id = nanoid(16);
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO agent_messages (id, sender_agent_id, recipient_agent_id, message_type, subject, payload_json, status, correlation_id, idempotency_key, created_at) ' +
      "VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?)"
    ).run(id, sender, recipient, type, safeSubject || null, payloadJson, correlation, key, now);
    return this.getMessageForAgent({ messageId: id, agentId: sender });
  },

  getMessageForAgent({ messageId, agentId } = {}) {
    const actor = validateAgentMessageIdentity(agentId, 'agentId');
    return parseAgentMessage(getDb().prepare(
      'SELECT * FROM agent_messages WHERE id = ? AND (sender_agent_id = ? OR recipient_agent_id = ?)'
    ).get(String(messageId), actor, actor));
  },

  listInbox({ agentId, status = 'PENDING', limit = 50 } = {}) {
    const recipient = validateAgentMessageIdentity(agentId, 'agentId');
    const clauses = ['recipient_agent_id = ?'];
    const params = [recipient];
    if (status && status !== 'ALL') {
      if (!['PENDING', 'ACKNOWLEDGED'].includes(status)) throw new Error('status must be PENDING, ACKNOWLEDGED, or ALL');
      clauses.push('status = ?');
      params.push(status);
    }
    params.push(Math.max(1, Math.min(Number(limit) || 50, 100)));
    return getDb().prepare(
      'SELECT * FROM agent_messages WHERE ' + clauses.join(' AND ') + ' ORDER BY created_at DESC LIMIT ?'
    ).all(...params).map(parseAgentMessage);
  },

  listOutbox({ agentId, limit = 50 } = {}) {
    const sender = validateAgentMessageIdentity(agentId, 'agentId');
    return getDb().prepare(
      'SELECT * FROM agent_messages WHERE sender_agent_id = ? ORDER BY created_at DESC LIMIT ?'
    ).all(sender, Math.max(1, Math.min(Number(limit) || 50, 100))).map(parseAgentMessage);
  },

  acknowledge({ messageId, agentId } = {}) {
    const recipient = validateAgentMessageIdentity(agentId, 'agentId');
    const id = String(messageId || '').trim();
    if (!id) throw new Error('messageId is required');
    const db = getDb();
    const row = db.prepare(
      'SELECT * FROM agent_messages WHERE id = ? AND recipient_agent_id = ?'
    ).get(id, recipient);
    if (!row) return null;
    if (row.status === 'PENDING') {
      db.prepare(
        "UPDATE agent_messages SET status = 'ACKNOWLEDGED', acknowledged_at = ? WHERE id = ? AND recipient_agent_id = ? AND status = 'PENDING'"
      ).run(new Date().toISOString(), id, recipient);
    }
    return parseAgentMessage(db.prepare(
      'SELECT * FROM agent_messages WHERE id = ? AND recipient_agent_id = ?'
    ).get(id, recipient));
  },
};

