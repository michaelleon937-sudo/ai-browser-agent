import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { invokeControlToolMock } = vi.hoisted(() => ({ invokeControlToolMock: vi.fn() }));
vi.mock('../../control/invoke.js', () => ({ invokeControlTool: invokeControlToolMock }));

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'a2a-gateway-'));
process.env.DATA_DIR = tmpRoot;
process.env.NODE_ENV = 'test';

const { registerA2ARoutes } = await import('../../control/a2a.js');

let server;
let baseUrl;

const auth = (req, res, next) => {
  if (req.headers.authorization !== 'Bearer test-control-token') {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  req.controlAuth = { operatorId: 'a2a-client' };
  return next();
};
const tenant = (req, res, next) => {
  req.nexoraTenant = { tenantId: 'tenant-a', operatorId: 'operator-a' };
  return next();
};

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  const router = express.Router();
  registerA2ARoutes(router, { controlAuthMiddleware: auth, tenantContextMiddleware: tenant });
  app.use('/api/control/v1', router);
  server = await new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/control/v1`;
});

afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

describe('A2A JSON-RPC gateway', () => {
  beforeEach(() => invokeControlToolMock.mockReset());

  it('publishes an agent card with the configured A2A endpoint and supported capabilities', async () => {
    const response = await fetch(`${baseUrl}/a2a/agent-card`);
    const card = await response.json();
    expect(response.status).toBe(200);
    expect(card.protocolVersion).toBe('0.3.0');
    expect(card.url).toBe(`${baseUrl}/a2a`);
    expect(card.capabilities.streaming).toBe(false);
    expect(card.securitySchemes.bearerAuth.scheme).toBe('bearer');
    expect(card.skills.map((skill) => skill.id)).toContain('browser-automation');
  });

  it('creates and starts a task through the policy-enforced Control invocation path', async () => {
    invokeControlToolMock
      .mockResolvedValueOnce({ ok: true, status: 200, body: { result: { task: { id: 'task-1' } } } })
      .mockResolvedValueOnce({ ok: true, status: 200, body: { result: { runId: 'run-1', taskId: 'task-1', status: 'running' } } });

    const response = await fetch(`${baseUrl}/a2a`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer test-control-token',
        'idempotency-key': 'client-request-1',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 'rpc-1',
        method: 'message/send',
        params: {
          tenantId: 'tenant-attacker-must-not-win',
          message: { role: 'user', parts: [{ kind: 'text', text: 'Research a company and prepare a preview brief.' }] },
        },
      }),
    });

    const payload = await response.json();
    expect(response.status).toBe(200);
    expect(payload.result).toMatchObject({
      id: 'run-1',
      contextId: 'task-1',
      status: { state: 'working' },
    });
    expect(invokeControlToolMock).toHaveBeenCalledTimes(2);
    expect(invokeControlToolMock).toHaveBeenNthCalledWith(1, expect.objectContaining({
      toolName: 'agent.create_task',
      tenantId: 'tenant-a',
      operatorId: 'operator-a:tenant-a',
      source: 'a2a',
      args: expect.objectContaining({ goal: 'Research a company and prepare a preview brief.' }),
    }));
    expect(invokeControlToolMock).toHaveBeenNthCalledWith(2, expect.objectContaining({
      toolName: 'agent.run_task',
      tenantId: 'tenant-a',
      operatorId: 'operator-a:tenant-a',
      args: { taskId: 'task-1' },
    }));
    expect(invokeControlToolMock.mock.calls[0][0].idempotencyKey).toMatch(/^[a-f0-9]{64}$/);
    expect(invokeControlToolMock.mock.calls[1][0].idempotencyKey).toMatch(/^[a-f0-9]{64}$/);
  });

  it('reuses a tenant-scoped context for a follow-up message', async () => {
    invokeControlToolMock.mockResolvedValueOnce({
      ok: true, status: 200, body: { result: { runId: 'run-2', taskId: 'task-existing', status: 'queued' } },
    });
    const response = await fetch(`${baseUrl}/a2a`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer test-control-token' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'message/send',
        params: { message: { role: 'user', contextId: 'task-existing', parts: [{ kind: 'text', text: 'Continue with the next step.' }] } },
      }),
    });
    const payload = await response.json();
    expect(payload.result.contextId).toBe('task-existing');
    expect(invokeControlToolMock).toHaveBeenCalledTimes(1);
    expect(invokeControlToolMock).toHaveBeenCalledWith(expect.objectContaining({
      toolName: 'agent.run_task',
      tenantId: 'tenant-a',
      args: { taskId: 'task-existing' },
    }));
  });

  it('returns task state and bounded result artifacts from tasks/get', async () => {
    invokeControlToolMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      body: { result: { run: { id: 'run-3', task_id: 'task-3', status: 'completed', result_json: '{"summary":"verified"}' } } },
    });
    const response = await fetch(`${baseUrl}/a2a`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer test-control-token' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 'rpc-3', method: 'tasks/get', params: { id: 'run-3' } }),
    });
    const payload = await response.json();
    expect(payload.result.status.state).toBe('completed');
    expect(payload.result.contextId).toBe('task-3');
    expect(payload.result.artifacts[0].parts[0].text).toContain('verified');
    expect(invokeControlToolMock).toHaveBeenCalledWith(expect.objectContaining({
      toolName: 'agent.get_run',
      tenantId: 'tenant-a',
      args: { runId: 'run-3' },
    }));
  });

  it('rejects unauthenticated calls and invalid methods without invoking tools', async () => {
    const unauthenticated = await fetch(`${baseUrl}/a2a`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'message/send', params: { message: { text: 'hello' } } }),
    });
    expect(unauthenticated.status).toBe(401);

    const unsupported = await fetch(`${baseUrl}/a2a`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer test-control-token' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tasks/cancel', params: { id: 'run-1' } }),
    });
    expect((await unsupported.json()).error.code).toBe(-32601);
    expect(invokeControlToolMock).not.toHaveBeenCalled();
  });

  it('rejects oversized and empty messages without starting work', async () => {
    for (const text of ['', 'x'.repeat(8_001)]) {
      const response = await fetch(`${baseUrl}/a2a`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer test-control-token' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 'invalid', method: 'message/send', params: { message: { text } } }),
      });
      expect((await response.json()).error.code).toBe(-32602);
    }
    expect(invokeControlToolMock).not.toHaveBeenCalled();
  });
});
