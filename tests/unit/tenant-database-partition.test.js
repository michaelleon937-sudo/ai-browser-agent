import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tenant-db-partition-'));
const legacyPath = path.join(root, 'agent.db');
process.env.DATA_DIR = root;
process.env.DATABASE_PATH = legacyPath;
process.env.NODE_ENV = 'test';

const database = await import('../../database/index.js');
const { withTenant } = await import('../../browser/tenant-context.js');

beforeAll(() => database.migrate());

afterAll(() => {
  try { database.closeDb(); } catch {}
  fs.rmSync(root, { recursive: true, force: true });
});

describe('per-tenant database partitions', () => {
  it('keeps the configured database as the legacy partition', () => {
    const legacy = database.getDb();
    legacy.prepare(
      'INSERT INTO companies (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
    ).run('legacy-company', 'Legacy Company', '2026-01-01', '2026-01-01');

    expect(database.getDb().prepare('SELECT name FROM companies WHERE id = ?').get('legacy-company').name)
      .toBe('Legacy Company');
    expect(withTenant('tenant-a', () => database.getDb()
      .prepare('SELECT * FROM companies WHERE id = ?').get('legacy-company'))).toBeUndefined();
  });

  it('uses a separate persistent database connection and file for each tenant', () => {
    const aDb = withTenant('tenant-a', () => database.getDb());
    const bDb = withTenant('tenant-b', () => database.getDb());
    expect(aDb).not.toBe(bDb);
    expect(withTenant('tenant-a', () => database.getDb())).toBe(aDb);

    withTenant('tenant-a', () => aDb.prepare(
      'INSERT INTO companies (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
    ).run('shared-id', 'Tenant A Company', '2026-01-01', '2026-01-01'));

    withTenant('tenant-b', () => bDb.prepare(
      'INSERT INTO companies (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
    ).run('shared-id', 'Tenant B Company', '2026-01-01', '2026-01-01'));

    expect(withTenant('tenant-a', () => database.getDb()
      .prepare('SELECT name FROM companies WHERE id = ?').get('shared-id').name))
      .toBe('Tenant A Company');
    expect(withTenant('tenant-b', () => database.getDb()
      .prepare('SELECT name FROM companies WHERE id = ?').get('shared-id').name))
      .toBe('Tenant B Company');
    expect(database.getDb().prepare('SELECT * FROM companies WHERE id = ?').get('shared-id'))
      .toBeUndefined();
  });

  it('registers tenant partitions centrally for scheduler discovery', () => {
    expect(database.tasks.listTenantIds()).toEqual(['legacy', 'tenant-a', 'tenant-b']);
  });

  it('keeps each tenant database durable across connection closure', () => {
    withTenant('tenant-a', () => database.getDb()
      .prepare('INSERT INTO companies (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)')
      .run('durable-a', 'Durable A', '2026-01-01', '2026-01-01'));

    database.closeDb();

    const reopened = withTenant('tenant-a', () => database.getDb());
    expect(withTenant('tenant-a', () => reopened
      .prepare('SELECT name FROM companies WHERE id = ?').get('durable-a').name))
      .toBe('Durable A');
    expect(database.tasks.listTenantIds()).toEqual(['legacy', 'tenant-a', 'tenant-b']);
  });
});
