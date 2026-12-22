// tests/unit/tenant-idempotency.test.js
// Regression tests for cross-tenant idempotency collisions.
//
// Before tenant scoping, control_idempotency.idempotency_key was globally
// UNIQUE and every MCP call was attributed to one hardcoded operator. A tenant
// replaying a key that another tenant had already used either received the
// other tenant's stored result or was wrongly rejected as a conflict.
//
// These tests use a real SQLite database and the real store, so both the
// UNIQUE constraint and the table rebuild are exercised for real. config
// resolves the database path once at import, so a single database file is
// shared for the file and state is reset explicitly between tests.

import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aba-idem-'));
process.env.DATA_DIR = tmpRoot;
process.env.DATABASE_PATH = path.join(tmpRoot, 'test.db');

const mod = await import('../../database/index.js');
mod.migrate();
const db = mod.getDb();

function resetIdempotencyTable() {
  db.exec('DELETE FROM control_idempotency');
}

afterAll(() => {
  try { mod.closeDb(); } catch {}
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

describe('tenant-scoped idempotency', () => {
  beforeEach(resetIdempotencyTable);

  it('allows the same key to be used by two different tenants', () => {
    mod.controlIdempotency.create({
      idempotencyKey: 'shared-key',
      operatorId: 'op-a',
      toolName: 'agent.create_task',
      requestHash: 'hash-a',
      status: 'completed',
      result: { tenant: 'a' },
      tenantId: 'tenant-a',
    });

    expect(() => mod.controlIdempotency.create({
      idempotencyKey: 'shared-key',
      operatorId: 'op-b',
      toolName: 'agent.create_task',
      requestHash: 'hash-b',
      status: 'completed',
      result: { tenant: 'b' },
      tenantId: 'tenant-b',
    })).not.toThrow();

    expect(db.prepare('SELECT COUNT(*) c FROM control_idempotency').get().c).toBe(2);
  });

  it('never returns another tenant row for the same key', () => {
    mod.controlIdempotency.create({
      idempotencyKey: 'k',
      operatorId: 'op-a',
      toolName: 't',
      requestHash: 'h',
      status: 'completed',
      result: { secret: 'tenant-a-data' },
      tenantId: 'tenant-a',
    });

    expect(mod.controlIdempotency.getByKey('k', 'tenant-b')).toBeUndefined();
    expect(JSON.parse(mod.controlIdempotency.getByKey('k', 'tenant-a').result))
      .toEqual({ secret: 'tenant-a-data' });
  });

  it('scopes updates so one tenant cannot overwrite another', () => {
    mod.controlIdempotency.create({
      idempotencyKey: 'k',
      operatorId: 'op-a',
      toolName: 't',
      requestHash: 'h',
      status: 'started',
      result: null,
      tenantId: 'tenant-a',
    });

    expect(mod.controlIdempotency.update('k', { status: 'hijacked' }, 'tenant-b')).toBeNull();
    expect(mod.controlIdempotency.getByKey('k', 'tenant-a').status).toBe('started');
  });

  it('still enforces uniqueness within a single tenant', () => {
    mod.controlIdempotency.create({
      idempotencyKey: 'dup',
      operatorId: 'op',
      toolName: 't',
      requestHash: 'h1',
      status: 'completed',
      result: null,
      tenantId: 'tenant-a',
    });

    expect(() => mod.controlIdempotency.create({
      idempotencyKey: 'dup',
      operatorId: 'op',
      toolName: 't',
      requestHash: 'h2',
      status: 'completed',
      result: null,
      tenantId: 'tenant-a',
    })).toThrow(/UNIQUE/i);
  });

  it('attributes unscoped writes to the legacy tenant', () => {
    mod.controlIdempotency.create({
      idempotencyKey: 'unscoped',
      operatorId: 'op',
      toolName: 't',
      requestHash: 'h',
      status: 'completed',
      result: null,
    });

    expect(mod.controlIdempotency.getByKey('unscoped', 'legacy')).toBeDefined();
    expect(mod.controlIdempotency.getByKey('unscoped', 'tenant-a')).toBeUndefined();
  });

  it('rebuilds a legacy table and preserves existing rows', () => {
    // Simulate a database created before tenant scoping existed.
    db.exec('DROP TABLE control_idempotency');
    db.exec(`
      CREATE TABLE control_idempotency (
        id TEXT PRIMARY KEY,
        idempotency_key TEXT NOT NULL UNIQUE,
        operator_id TEXT NOT NULL,
        tool_name TEXT NOT NULL,
        request_hash TEXT NOT NULL,
        status TEXT NOT NULL,
        result TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO control_idempotency VALUES
        ('id1','old-key','mcp-operator','t','h','completed','{"v":1}','2026-01-01','2026-01-01');
    `);

    mod.migrate();

    const cols = db.prepare('PRAGMA table_info(control_idempotency)').all().map((c) => c.name);
    expect(cols).toContain('tenant_id');

    // The old row survives under the legacy tenant, so an old key still replays.
    const row = mod.controlIdempotency.getByKey('old-key', 'legacy');
    expect(row).toBeDefined();
    expect(JSON.parse(row.result)).toEqual({ v: 1 });

    // The rebuilt table accepts the same key for a real tenant.
    expect(() => mod.controlIdempotency.create({
      idempotencyKey: 'old-key',
      operatorId: 'op',
      toolName: 't',
      requestHash: 'h2',
      status: 'started',
      result: null,
      tenantId: 'tenant-a',
    })).not.toThrow();
  });

  it('is replay-safe: migrate can run repeatedly', () => {
    expect(() => mod.migrate()).not.toThrow();
    expect(() => mod.migrate()).not.toThrow();

    const cols = db.prepare('PRAGMA table_info(control_idempotency)').all().map((c) => c.name);
    expect(cols.filter((c) => c === 'tenant_id')).toHaveLength(1);
  });
});
