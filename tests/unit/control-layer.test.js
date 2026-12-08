// tests/unit/control-layer.test.js
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { FORBIDDEN_TOOLS, ALLOWED_TOOLS, evaluatePolicy, isForbiddenTool } from '../../control/policy.js';
import { sanitizeForAudit } from '../../control/audit.js';
import { canRetry, incrementAttempt, getOrCreateSession } from '../../control/repair.js';

let migrate, closeDb, tasks, runs, operatorAuditLog, controlIdempotency, agentMessages, getDb;
let hashRequest, invokeControlTool;
let createControlRouter;
let tmpDbPath;
let app;
let token;
let signTenantToken;
let withTenant;
const TENANT_SECRET = 'control-layer-tenant-secret-for-unit-tests-32-bytes';

async function request(method, url, { headers = {}, body } = {}) {
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const { port } = server.address();
  try {
    const res = await fetch(`http://127.0.0.1:${port}${url}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { json = text; }
    return { status: res.status, json };
  } finally {
    await new Promise((r) => server.close(r));
  }
}

beforeAll(async () => {
  tmpDbPath = path.join(os.tmpdir(), `control-layer-${Date.now()}.db`);
  process.env.DATABASE_PATH = tmpDbPath;
  process.env.DATA_DIR = path.dirname(tmpDbPath);
  process.env.NODE_ENV = 'test';
  process.env.AI_PROVIDER = 'stub';
  token = 'test-control-token-phase5b';
  process.env.CONTROL_TOKEN = token;
  process.env.MAX_REPAIR_ATTEMPTS = '3';
  ({ migrate, closeDb, tasks, runs, operatorAuditLog, controlIdempotency, agentMessages, getDb } = await import('../../database/index.js'));
  ({ hashRequest } = await import('../../control/idempotency.js'));
  ({ invokeControlTool } = await import('../../control/invoke.js'));
  migrate();
  ({ createControlRouter } = await import('../../control/index.js'));
  ({ signTenantToken } = await import('../../control/tenant-auth.js'));
  ({ withTenant } = await import('../../browser/tenant-context.js'));
  app = express();
  app.use(express.json());
  app.use('/api/control/v1', createControlRouter());
});

afterEach(() => {
  delete process.env.NEXORA_AGENT_SHARED_SECRET;
});

afterAll(() => {
  try { closeDb(); } catch {}
  try { fs.unlinkSync(tmpDbPath); } catch {}
  delete process.env.NEXORA_AGENT_SHARED_SECRET;
});

describe('policy', () => {
  it('does not register forbidden tools', () => {
    for (const t of FORBIDDEN_TOOLS) {
      expect(ALLOWED_TOOLS.includes(t)).toBe(false);
      expect(isForbiddenTool(t)).toBe(true);
    }
  });
  it('blocks master writes and production deploy', () => {
    expect(evaluatePolicy({ toolName: 'github.modify_file', args: { branch: 'master', approved: true } }).allow).toBe(false);
    expect(evaluatePolicy({ toolName: 'render.deploy', args: { target: 'production', approved: true } }).allow).toBe(false);
  });

  it('requires explicit approval for invoice approval and payment request creation', () => {
    expect(evaluatePolicy({ toolName: 'crm.approve_invoice', args: {} })).toMatchObject({ allow: false, status: 403 });
    expect(evaluatePolicy({ toolName: 'crm.approve_invoice', args: { approved: true } }).allow).toBe(true);
    expect(evaluatePolicy({ toolName: 'payment.create', args: {} })).toMatchObject({ allow: false, status: 403 });
    expect(evaluatePolicy({ toolName: 'payment.create', args: { approved: true } }).allow).toBe(true);
  });
  it('requires approval for github.modify_file on repair/*', () => {
    const denied = evaluatePolicy({ toolName: 'github.modify_file', args: { branch: 'repair/abc' } });
    expect(denied.allow).toBe(false);
    const ok = evaluatePolicy({ toolName: 'github.modify_file', args: { branch: 'repair/abc', approved: true } });
    expect(ok.allow).toBe(true);
  });
});

describe('auth', () => {
  it('unauthorized → 401', async () => {
    const res = await request('POST', '/api/control/v1/tools/agent.health_check', { body: {} });
    expect(res.status).toBe(401);
  });
  it('wrong token → 401', async () => {
    const res = await request('POST', '/api/control/v1/tools/agent.health_check', {
      headers: { Authorization: 'Bearer wrong-token' }, body: {},
    });
    expect(res.status).toBe(401);
  });
  it('health check reports database', async () => {
    const res = await request('POST', '/api/control/v1/tools/agent.health_check', {
      headers: { Authorization: `Bearer ${token}` }, body: {},
    });
    expect(res.json.result.database.ok).toBe(true);
  });
  it('authorized works', async () => {
    const res = await request('POST', '/api/control/v1/tools/agent.health_check', {
      headers: { Authorization: `Bearer ${token}` }, body: {},
    });
    expect(res.status).toBe(200);
    expect(res.json.ok).toBe(true);
  });
});

describe('forbidden and idempotency', () => {
  it('outreach.send → 403', async () => {
    const res = await request('POST', '/api/control/v1/tools/outreach.send', {
      headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': 'x' }, body: {},
    });
    expect(res.status).toBe(403);
  });
  it('mutation without key rejected', async () => {
    const res = await request('POST', '/api/control/v1/tools/agent.create_task', {
      headers: { Authorization: `Bearer ${token}` },
      body: { name: 'A', goal: 'B' },
    });
    expect(res.status).toBe(400);
  });
  it('duplicate key does not create twice', async () => {
    const key = `dup-${Date.now()}`;
    const body = { name: 'Idempotent Task', goal: 'noop' };
    const first = await request('POST', '/api/control/v1/tools/agent.create_task', {
      headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': key }, body,
    });
    expect(first.status).toBe(200);
    const second = await request('POST', '/api/control/v1/tools/agent.create_task', {
      headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': key }, body,
    });
    expect(second.json.replayed).toBe(true);
    expect(second.json.result.task.id).toBe(first.json.result.task.id);
    expect(controlIdempotency.getByKey(key, 'legacy')).toBeTruthy();
  });

  it('canonicalizes object key order in idempotency hashes', () => {
    expect(hashRequest('agent.create_task', { name: 'A', goal: 'B' }))
      .toBe(hashRequest('agent.create_task', { goal: 'B', name: 'A' }));
  });

  it('rejects reuse of an idempotency key for a different payload', async () => {
    const key = `conflict-${Date.now()}`;
    const body = { name: 'different payload', goal: 'noop' };
    controlIdempotency.create({
      idempotencyKey: key, operatorId: 'control-operator', toolName: 'agent.create_task',
      requestHash: 'different-request-hash', status: 'completed',
      result: { ok: true, task: { id: 'old-task' } }, tenantId: 'legacy',
    });
    const before = tasks.list({ limit: 500 }).length;
    const res = await request('POST', '/api/control/v1/tools/agent.create_task', {
      headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': key }, body,
    });
    expect(res.status).toBe(409);
    expect(res.json.code).toBe('IDEMPOTENCY_KEY_CONFLICT');
    expect(tasks.list({ limit: 500 })).toHaveLength(before);
  });

  it('does not report a failed prior mutation as successful on replay', async () => {
    const key = `failed-replay-${Date.now()}`;
    const body = { name: 'failed replay', goal: 'noop' };
    controlIdempotency.create({
      idempotencyKey: key, operatorId: 'control-operator', toolName: 'agent.create_task',
      requestHash: hashRequest('agent.create_task', body), status: 'failed',
      result: { error: 'provider timed out' }, tenantId: 'legacy',
    });
    const before = tasks.list({ limit: 500 }).length;
    const res = await request('POST', '/api/control/v1/tools/agent.create_task', {
      headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': key }, body,
    });
    expect(res.status).toBe(409);
    expect(res.json.ok).toBe(false);
    expect(res.json.code).toBe('IDEMPOTENCY_PREVIOUSLY_FAILED');
    expect(res.json.error).toContain('provider timed out');
    expect(tasks.list({ limit: 500 })).toHaveLength(before);
  });

  it('does not report an in-progress mutation as successful on replay', async () => {
    const key = `in-progress-${Date.now()}`;
    const body = { name: 'in progress', goal: 'noop' };
    controlIdempotency.create({
      idempotencyKey: key, operatorId: 'control-operator', toolName: 'agent.create_task',
      requestHash: hashRequest('agent.create_task', body), status: 'started',
      result: null, tenantId: 'legacy',
    });
    const res = await request('POST', '/api/control/v1/tools/agent.create_task', {
      headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': key }, body,
    });
    expect(res.status).toBe(409);
    expect(res.json.ok).toBe(false);
    expect(res.json.code).toBe('IDEMPOTENCY_IN_PROGRESS');
  });

  it('does not mark another request failed when a duplicate-key insert races', async () => {
    const key = `race-${Date.now()}`;
    const body = { name: 'concurrent request', goal: 'noop' };
    const existing = controlIdempotency.create({
      idempotencyKey: key, operatorId: 'control-operator', toolName: 'agent.create_task',
      requestHash: hashRequest('agent.create_task', body), status: 'started',
      result: null, tenantId: 'legacy',
    });
    const getSpy = vi.spyOn(controlIdempotency, 'getByKey')
      .mockReturnValueOnce(null)
      .mockReturnValue(existing);
    const createSpy = vi.spyOn(controlIdempotency, 'create')
      .mockImplementation(() => { throw new Error('UNIQUE constraint failed: control_idempotency.idempotency_key'); });
    const updateSpy = vi.spyOn(controlIdempotency, 'update');
    try {
      const result = await invokeControlTool({
        toolName: 'agent.create_task', args: body, operatorId: 'control-operator',
        idempotencyKey: key, tenantId: 'legacy',
      });
      expect(result.ok).toBe(false);
      expect(updateSpy).not.toHaveBeenCalled();
    } finally {
      getSpy.mockRestore();
      createSpy.mockRestore();
      updateSpy.mockRestore();
    }
  });

  it('the same key from two tenants does not replay across tenants', async () => {
    process.env.NEXORA_AGENT_SHARED_SECRET = TENANT_SECRET;
    const key = `shared-${Date.now()}`;
    const body = { name: 'Scoped Task', goal: 'noop' };

    const a = await request('POST', '/api/control/v1/tools/agent.create_task', {
      headers: {
        Authorization: `Bearer ${token}`,
        'Idempotency-Key': key,
        'X-Nexora-Tenant-Token': signTenantToken({ tenantId: 'tenant-a' }, TENANT_SECRET),
      },
      body,
    });
    expect(a.status).toBe(200);
    expect(a.json.replayed).toBeUndefined();

    // tenant-b reuses the key. It must run its own call, not receive tenant-a's
    // stored result.
    const b = await request('POST', '/api/control/v1/tools/agent.create_task', {
      headers: {
        Authorization: `Bearer ${token}`,
        'Idempotency-Key': key,
        'X-Nexora-Tenant-Token': signTenantToken({ tenantId: 'tenant-b' }, TENANT_SECRET),
      },
      body,
    });
    expect(b.status).toBe(200);
    expect(b.json.replayed).toBeUndefined();
    expect(b.json.result.task.id).not.toBe(a.json.result.task.id);

    // Each tenant still replays its own row.
    const aReplay = await request('POST', '/api/control/v1/tools/agent.create_task', {
      headers: {
        Authorization: `Bearer ${token}`,
        'Idempotency-Key': key,
        'X-Nexora-Tenant-Token': signTenantToken({ tenantId: 'tenant-a' }, TENANT_SECRET),
      },
      body,
    });
    expect(aReplay.json.replayed).toBe(true);
    expect(aReplay.json.result.task.id).toBe(a.json.result.task.id);
  });

  it('rejects unsigned tenant headers when multi-tenant authentication is enabled', async () => {
    process.env.NEXORA_AGENT_SHARED_SECRET = TENANT_SECRET;
    const res = await request('POST', '/api/control/v1/tools/agent.create_task', {
      headers: {
        Authorization: `Bearer ${token}`,
        'Idempotency-Key': `unsigned-${Date.now()}`,
        'X-Tenant-Id': 'tenant-attacker',
      },
      body: { name: 'Unsigned tenant', goal: 'must reject' },
    });
    expect(res.status).toBe(401);
  });

  it('records the tenant on the audit trail', async () => {
    process.env.NEXORA_AGENT_SHARED_SECRET = TENANT_SECRET;
    const res = await request('POST', '/api/control/v1/tools/agent.create_task', {
      headers: {
        Authorization: `Bearer ${token}`,
        'Idempotency-Key': `audit-${Date.now()}`,
        'X-Nexora-Tenant-Token': signTenantToken({ tenantId: 'tenant-audit' }, TENANT_SECRET),
      },
      body: { name: 'Audited', goal: 'noop' },
    });
    expect(res.status).toBe(200);

    const row = withTenant('tenant-audit', () => operatorAuditLog.listRecent({ limit: 1 })[0]);
    expect(JSON.parse(row.details).tenantId).toBe('tenant-audit');
  });
});

describe('agent + audit + repair', () => {
  it('create/get/run returns runId and audit has no token', async () => {
    const created = await request('POST', '/api/control/v1/tools/agent.create_task', {
      headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': `ct-${Date.now()}` },
      body: { name: 'Control probe', goal: 'Complete immediately' },
    });
    const taskId = created.json.result.task.id;
    const ran = await request('POST', '/api/control/v1/tools/agent.run_task', {
      headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': `run-${Date.now()}` },
      body: { taskId },
    });
    expect(ran.json.result.runId).toBeTruthy();
    const got = await request('POST', '/api/control/v1/tools/agent.get_task', {
      headers: { Authorization: `Bearer ${token}` }, body: { taskId },
    });
    expect(got.json.result.task.id).toBe(taskId);
    const gr = await request('POST', '/api/control/v1/tools/agent.get_run', {
      headers: { Authorization: `Bearer ${token}` }, body: { runId: ran.json.result.runId },
    });
    expect(gr.json.result.run.id).toBe(ran.json.result.runId);
    const logs = await request('POST', '/api/control/v1/tools/agent.get_logs', {
      headers: { Authorization: `Bearer ${token}` }, body: { runId: ran.json.result.runId },
    });
    expect(logs.json.result).toHaveProperty('steps');
    expect(logs.json.result).toHaveProperty('errors');
    expect(logs.json.result).toHaveProperty('notifications');
    const serialized = JSON.stringify(operatorAuditLog.listRecent({ limit: 20 }));
    expect(serialized).not.toContain(token);
    expect(sanitizeForAudit({ CONTROL_TOKEN: token }).CONTROL_TOKEN).toBe('[REDACTED]');
  });
  it('retry_run on failed run', async () => {
    const task = tasks.create({ name: 'retry-me', goal: 'fail' });
    const failed = runs.start({ taskId: task.id });
    runs.finish(failed.id, { status: 'failed', errorMessage: 'boom' });
    const res = await request('POST', '/api/control/v1/tools/agent.retry_run', {
      headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': `retry-${Date.now()}` },
      body: { runId: failed.id },
    });
    expect(res.status).toBe(200);
    expect(res.json.result.runId).not.toBe(failed.id);
  });
  it('stops after max attempts', () => {
    const session = getOrCreateSession({ taskId: 'task-limit', initialRunId: 'run-0', maxAttempts: 3 });
    incrementAttempt(session.id);
    incrementAttempt(session.id);
    const last = incrementAttempt(session.id);
    expect(last.attempt_count).toBe(3);
    expect(canRetry(last)).toBe(false);
  });
});

describe('github/render HTTP policy', () => {
  it('master modification blocked', async () => {
    const res = await request('POST', '/api/control/v1/tools/github.modify_file', {
      headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': `gh-${Date.now()}` },
      body: { branch: 'master', path: 'x.js', content: 'no', message: 'no', approved: true },
    });
    expect(res.status).toBe(403);
  });
  it('repair branch without approval blocked', async () => {
    const res = await request('POST', '/api/control/v1/tools/github.modify_file', {
      headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': `gh2-${Date.now()}` },
      body: { branch: 'repair/x', path: 'x.js', content: 'no', message: 'no' },
    });
    expect(res.status).toBe(403);
  });
  it('staging deploy without approval blocked', async () => {
    const res = await request('POST', '/api/control/v1/tools/render.deploy', {
      headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': `rd2-${Date.now()}` },
      body: { target: 'staging' },
    });
    expect(res.status).toBe(403);
  });
  it('production deploy blocked', async () => {
    const res = await request('POST', '/api/control/v1/tools/render.deploy', {
      headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': `rd-${Date.now()}` },
      body: { target: 'production', approved: true },
    });
    expect(res.status).toBe(403);
  });
});


describe('agent-to-agent messaging through Control', () => {
  it('propagates the gateway idempotency key into the durable message row', async () => {
    const key = 'control-agent-message-' + Date.now();
    const body = {
      senderAgentId: 'coordinator_agent',
      recipientAgentId: 'worker_agent',
      messageType: 'task.assign',
      subject: 'Research task',
      payload: { task: 'collect public evidence' },
    };
    const first = await request('POST', '/api/control/v1/tools/agent.message_send', {
      headers: { Authorization: 'Bearer ' + token, 'Idempotency-Key': key },
      body,
    });
    expect(first.status).toBe(200);
    expect(first.json.result.message.status).toBe('PENDING');
    const messageId = first.json.result.message.id;
    const stored = getDb().prepare('SELECT idempotency_key FROM agent_messages WHERE id = ?').get(messageId);
    expect(stored.idempotency_key).toBe(key);

    const replay = await request('POST', '/api/control/v1/tools/agent.message_send', {
      headers: { Authorization: 'Bearer ' + token, 'Idempotency-Key': key },
      body,
    });
    expect(replay.status).toBe(200);
    expect(replay.json.replayed).toBe(true);
    expect(replay.json.result.message.id).toBe(messageId);
    const inbox = agentMessages.listInbox({ agentId: 'worker_agent' });
    expect(inbox.some((item) => item.id === messageId)).toBe(true);
    expect(getDb().prepare('SELECT COUNT(*) AS count FROM agent_messages WHERE idempotency_key = ?').get(key).count).toBe(1);
  });
});
