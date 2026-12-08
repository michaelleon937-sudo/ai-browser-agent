import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { invokeControlToolMock } = vi.hoisted(() => ({ invokeControlToolMock: vi.fn() }));
vi.mock('../../control/invoke.js', () => ({ invokeControlTool: invokeControlToolMock }));

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'a2a-gateway-'));
process.env.DATA_DIR = tmpRoot;
process.env.NODE_ENV = 'test';

const { registerA2ARoutes } = await import('../../control/a2a.js');
const { isAllowedTool, isMutatingTool } = await import('../../control/policy.js');

let server;
let baseUrl;

const auth = (req, res, next) => {
  if (req.headers.authorization !== 'Bearer test-control-token') return res.status(401).json({ error: 'Unauthorized' });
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

describe('A2A 1.0 JSON-RPC gateway', () => {
  beforeEach(() => invokeControlToolMock.mockReset());

  it('publishes an A2A 1.0 Agent Card', async () => {
    const response = await fetch(`${baseUrl}/a2a/agent-card`);
    const card = await response.json();
    expect(response.status).toBe(200);
    expect(card.supportedInterfaces[0]).toMatchObject({ protocolBinding: 'JSONRPC', protocolVersion: '1.0' });
    expect(card.supportedInterfaces[0].url).toBe(`${baseUrl}/a2a`);
    expect(card.capabilities.streaming).toBe(false);
    expect(card.securitySchemes.bearerAuth.scheme).toBe('bearer');
    expect(card.skills.map((skill) => skill.id)).toContain('browser-automation');
  });

  it('creates and starts a task through the policy-enforced Control invocation path', async () => {
    invokeControlToolMock
      .mockResolvedValueOnce({ ok: true, status: 200, body: { result: { task: { id: 'task-1', goal: 'Research a company', metadata_json: '{"a2aContextId":"ctx-1"}' } } } })
      .mockResolvedValueOnce({ ok: true, status: 200, body: { result: { runId: 'run-1', taskId: 'task-1', status: 'running' } } });

    const response = await fetch(`${baseUrl}/a2a`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer test-control-token', 'idempotency-key': 'client-request-1' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 'rpc-1',
        method: 'SendMessage',
        params: {
          tenant: 'tenant-attacker-must-not-win',
          message: {
            messageId: 'message-1',
            role: 'ROLE_USER',
            parts: [{ text: 'Research a company and prepare a preview brief.' }],
          },
        },
      }),
    });

    const payload = await response.json();
    expect(response.status).toBe(200);
    expect(payload.result.task).toMatchObject({
      id: 'task-1',
      contextId: 'ctx-1',
      status: { state: 'TASK_STATE_WORKING' },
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

  it('continues an existing task with tenant-bound context', async () => {
    invokeControlToolMock
      .mockResolvedValueOnce({ ok: true, status: 200, body: { result: { task: { id: 'task-existing', goal: 'Original goal', metadata_json: '{"a2aContextId":"ctx-existing"}' } } } })
      .mockResolvedValueOnce({ ok: true, status: 200, body: { result: { task: { id: 'task-existing', goal: 'Original goal\n\nFollow-up instruction: Continue with the next step.', metadata_json: '{"a2aContextId":"ctx-existing"}' } } } })
      .mockResolvedValueOnce({ ok: true, status: 200, body: { result: { runId: 'run-2', taskId: 'task-existing', status: 'queued' } } });

    const response = await fetch(`${baseUrl}/a2a`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer test-control-token' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'SendMessage',
        params: {
          message: {
            messageId: 'message-2',
            role: 'ROLE_USER',
            taskId: 'task-existing',
            contextId: 'ctx-existing',
            parts: [{ text: 'Continue with the next step.' }],
          },
        },
      }),
    });

    const payload = await response.json();
    expect(payload.result.task.id).toBe('task-existing');
    expect(payload.result.task.contextId).toBe('ctx-existing');
    expect(invokeControlToolMock).toHaveBeenNthCalledWith(1, expect.objectContaining({ toolName: 'agent.get_task', tenantId: 'tenant-a' }));
    expect(invokeControlToolMock).toHaveBeenNthCalledWith(2, expect.objectContaining({
      toolName: 'agent.update_task',
      tenantId: 'tenant-a',
      args: { taskId: 'task-existing', goal: 'Original goal\n\nFollow-up instruction: Continue with the next step.' },
    }));
  });

  it('returns task state and bounded result artifacts from GetTask', async () => {
    invokeControlToolMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      body: {
        result: {
          task: { id: 'task-3', status: 'success', metadata_json: '{"a2aContextId":"ctx-3"}' },
          latestRun: { id: 'run-3', task_id: 'task-3', status: 'completed', result_json: '{"summary":"verified"}' },
        },
      },
    });
    const response = await fetch(`${baseUrl}/a2a`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer test-control-token' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 'rpc-3', method: 'GetTask', params: { id: 'task-3' } }),
    });
    const payload = await response.json();
    expect(payload.result.status.state).toBe('TASK_STATE_COMPLETED');
    expect(payload.result.contextId).toBe('ctx-3');
    expect(payload.result.artifacts[0].parts[0].text).toContain('verified');
    expect(invokeControlToolMock).toHaveBeenCalledWith(expect.objectContaining({
      toolName: 'agent.get_task',
      tenantId: 'tenant-a',
      args: { taskId: 'task-3' },
    }));
  });

  it('lists tasks with bounded pagination and tenant-scoped status filters', async () => {
    invokeControlToolMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      body: {
        result: {
          tasks: [
            { task: { id: 'task-a', status: 'running', metadata_json: '{"a2aContextId":"ctx-a"}' }, latestRun: { id: 'run-a', status: 'running' } },
            { task: { id: 'task-b', status: 'success', metadata_json: '{"a2aContextId":"ctx-b"}' }, latestRun: { id: 'run-b', status: 'success' } },
          ],
        },
      },
    });
    const response = await fetch(`${baseUrl}/a2a`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer test-control-token' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'ListTasks', params: { pageSize: 1, status: 'TASK_STATE_WORKING' } }),
    });
    const payload = await response.json();
    expect(payload.result.tasks).toHaveLength(1);
    expect(payload.result.tasks[0].id).toBe('task-a');
    expect(payload.result.totalSize).toBe(1);
  });

  it('supports CancelTask and requests cooperative cancellation through the Control tool', async () => {
    invokeControlToolMock
      .mockResolvedValueOnce({ ok: true, status: 200, body: { result: { ok: true, cancelRequested: true, taskId: 'task-cancel-1', runId: 'run-cancel-1' } } })
      .mockResolvedValueOnce({ ok: true, status: 200, body: { result: { ok: true, task: { id: 'task-cancel-1', name: 'Cancelable task', goal: 'Stop safely', status: 'running', metadata_json: JSON.stringify({ a2aContextId: 'ctx-cancel-1' }) }, latestRun: { id: 'run-cancel-1', status: 'cancelling', started_at: new Date().toISOString() } } } });
    const response = await fetch(`${baseUrl}/a2a`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer test-control-token', 'idempotency-key': 'cancel-key-1' }, body: JSON.stringify({ jsonrpc: '2.0', id: 'cancel-1', method: 'CancelTask', params: { id: 'task-cancel-1' } }) });
    const payload = await response.json();
    expect(response.status).toBe(200);
    expect(payload.result.task.id).toBe('task-cancel-1');
    expect(payload.result.task.status.state).toBe('TASK_STATE_WORKING');
    expect(payload.result.task.status.message.parts[0].text).toMatch(/Cancellation requested/);
    expect(invokeControlToolMock).toHaveBeenNthCalledWith(1, expect.objectContaining({ toolName: 'agent.cancel_task', args: { taskId: 'task-cancel-1' }, tenantId: 'tenant-a' }));
  });

  it('rejects unauthenticated calls and unsupported methods without invoking tools', async () => {
    const unauthenticated = await fetch(`${baseUrl}/a2a`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'SendMessage', params: { message: { messageId: 'm1', role: 'ROLE_USER', parts: [{ text: 'hello' }] } } }),
    });
    expect(unauthenticated.status).toBe(401);

    const unsupported = await fetch(`${baseUrl}/a2a`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer test-control-token' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'UnsupportedMethod', params: { id: 'task-1' } }),
    });
    expect((await unsupported.json()).error.code).toBe(-32601);
    expect(invokeControlToolMock).not.toHaveBeenCalled();
  });

  it('registers A2A task update/list operations in the deny-by-default Control policy', () => {
    expect(isAllowedTool('agent.update_task')).toBe(true);
    expect(isAllowedTool('agent.list_tasks')).toBe(true);
    expect(isAllowedTool('agent.cancel_task')).toBe(true);
    expect(isMutatingTool('agent.update_task')).toBe(true);
    expect(isMutatingTool('agent.list_tasks')).toBe(false);
    expect(isMutatingTool('agent.cancel_task')).toBe(true);
  });

  it('rejects empty and oversized messages without starting work', async () => {
    for (const text of ['', 'x'.repeat(8_001)]) {
      const response = await fetch(`${baseUrl}/a2a`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer test-control-token' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 'invalid', method: 'SendMessage', params: { message: { messageId: 'invalid-message', role: 'ROLE_USER', parts: [{ text }] } } }),
      });
      expect((await response.json()).error.code).toBe(-32602);
    }
    expect(invokeControlToolMock).not.toHaveBeenCalled();
  });
});
