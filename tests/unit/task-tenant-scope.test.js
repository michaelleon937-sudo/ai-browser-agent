import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'task-tenant-scope-'));
const databasePath = path.join(root, 'legacy.db');
process.env.DATA_DIR = root;
process.env.DATABASE_PATH = databasePath;
process.env.NODE_ENV = 'test';
process.env.NEXORA_AGENT_SHARED_SECRET = '';

const legacyDb = new Database(databasePath);
legacyDb.exec(`
  CREATE TABLE tasks (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, goal TEXT NOT NULL,
    cron_expression TEXT, timezone TEXT, status TEXT NOT NULL DEFAULT 'idle',
    last_status TEXT, last_run_at TEXT, next_run_at TEXT, error_message TEXT,
    metadata_json TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  INSERT INTO tasks (id, name, goal, status, created_at, updated_at)
  VALUES ('legacy-task', 'Legacy task', 'Preserve old data', 'idle', '2026-01-01', '2026-01-01');
`);
legacyDb.close();

const database = await import('../../database/index.js');
const { withTenant } = await import('../../browser/tenant-context.js');

beforeAll(() => database.migrate());
afterAll(() => {
  try { database.closeDb(); } catch {}
  fs.rmSync(root, { recursive: true, force: true });
});

describe('tenant-scoped task persistence', () => {
  it('migrates old tasks to the legacy tenant without losing rows', () => {
    const row = database.tasks.get('legacy-task');
    expect(row).toBeDefined();
    expect(row.tenant_id).toBe('legacy');
    expect(database.tasks.get('ad-hoc')).toBeDefined();
  });

  it('isolates task reads, updates, lists and deletes by verified tenant context', () => {
    const a = withTenant('tenant-a', () => database.tasks.create({ name: 'A task', goal: 'A checkpoint' }));
    const b = withTenant('tenant-b', () => database.tasks.create({ name: 'B task', goal: 'B checkpoint' }));

    expect(withTenant('tenant-a', () => database.tasks.get(a.id)).id).toBe(a.id);
    expect(withTenant('tenant-a', () => database.tasks.get(b.id))).toBeUndefined();
    expect(withTenant('tenant-b', () => database.tasks.get(a.id))).toBeUndefined();

    expect(withTenant('tenant-a', () => database.tasks.list()).map((task) => task.id).filter((id) => id !== 'ad-hoc')).toEqual([a.id]);
    expect(withTenant('tenant-b', () => database.tasks.list()).map((task) => task.id).filter((id) => id !== 'ad-hoc')).toEqual([b.id]);

    expect(withTenant('tenant-a', () => database.tasks.update(b.id, { goal: 'hijack' }))).toBeNull();
    withTenant('tenant-a', () => database.tasks.remove(b.id));
    expect(withTenant('tenant-b', () => database.tasks.get(b.id)).id).toBe(b.id);
    expect(database.tasks.listTenantIds()).toEqual(['legacy', 'tenant-a', 'tenant-b']);
  });

  it('keeps legacy tasks invisible to tenant-scoped callers', () => {
    expect(withTenant('tenant-a', () => database.tasks.get('legacy-task'))).toBeUndefined();
    expect(database.tasks.get('legacy-task').name).toBe('Legacy task');
  });
});
