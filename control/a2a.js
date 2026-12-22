// control/a2a.js
// A2A 1.0 JSON-RPC adapter. All task mutations use the existing Control
// invocation path, preserving policy, tenant scoping, audit and idempotency.

import { createHash, randomUUID } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { invokeControlTool } from './invoke.js';
import { LEGACY_TENANT } from '../database/index.js';

const MAX_GOAL_LENGTH = 8_000;
const MAX_CONTEXT_ID_LENGTH = 128;
const MAX_TASK_PAGE = 100;

function rpcError(res, id, code, message, data) {
  const error = { code, message };
  if (data !== undefined) error.data = data;
  return res.status(200).json({ jsonrpc: '2.0', id: id ?? null, error });
}

function deriveIdempotencyKey(tenantId, requestKey, action) {
  return createHash('sha256')
    .update(`a2a\0${tenantId}\0${requestKey}\0${action}`)
    .digest('hex');
}

function extractText(message) {
  const parts = Array.isArray(message?.parts) ? message.parts : [];
  return parts
    .filter((part) => part && typeof part.text === 'string' && (!part.kind || part.kind === 'text'))
    .map((part) => part.text.trim())
    .filter(Boolean)
    .join('\n')
    .trim();
}

function taskState(status) {
  const value = String(status || '').toLowerCase();
  if (['idle', 'queued', 'pending', 'submitted', 'created'].includes(value)) return 'TASK_STATE_SUBMITTED';
  if (['running', 'processing', 'retrying', 'cancelling'].includes(value)) return 'TASK_STATE_WORKING';
  if (['awaiting_approval', 'blocked', 'input_required'].includes(value)) return 'TASK_STATE_INPUT_REQUIRED';
  if (['success', 'completed', 'complete', 'succeeded'].includes(value)) return 'TASK_STATE_COMPLETED';
  if (['cancelled', 'canceled'].includes(value)) return 'TASK_STATE_CANCELED';
  if (['failed', 'error'].includes(value)) return 'TASK_STATE_FAILED';
  if (['rejected'].includes(value)) return 'TASK_STATE_REJECTED';
  return 'TASK_STATE_UNSPECIFIED';
}

function parseMetadata(task) {
  try {
    return typeof task?.metadata_json === 'string'
      ? JSON.parse(task.metadata_json)
      : (task?.metadata || {});
  } catch {
    return {};
  }
}

function taskFromRecord(task, latestRun = null) {
  const metadata = parseMetadata(task);
  const state = taskState(latestRun?.status || task.status);
  const contextId = metadata.a2aContextId || metadata.contextId || task.id;
  const timestamp = latestRun?.finished_at || latestRun?.started_at || task.updated_at || task.created_at;
  const status = { state };
  if (timestamp) status.timestamp = timestamp;

  const messageText = latestRun?.error_message || latestRun?.errorMessage || task.error_message;
  if (messageText && state === 'TASK_STATE_FAILED') {
    status.message = {
      messageId: randomUUID(),
      contextId: String(contextId),
      taskId: String(task.id),
      role: 'ROLE_AGENT',
      parts: [{ text: String(messageText).slice(0, 2_000) }],
    };
  }

  const result = {
    id: String(task.id),
    contextId: String(contextId),
    status,
    artifacts: [],
    metadata: { protocol: 'a2a' },
  };

  const rawResult = latestRun?.result_json ?? latestRun?.result;
  if (rawResult != null) {
    let text;
    try {
      const parsed = typeof rawResult === 'string' ? JSON.parse(rawResult) : rawResult;
      text = typeof parsed === 'string' ? parsed : JSON.stringify(parsed);
    } catch {
      text = String(rawResult);
    }
    if (text) {
      result.artifacts.push({
        artifactId: `run-${latestRun.id}-result`,
        name: 'Run result',
        parts: [{ text: text.slice(0, 30_000) }],
      });
    }
  }
  return result;
}

function unwrap(outcome) {
  if (!outcome?.ok || outcome.status >= 400) {
    const error = new Error(outcome?.body?.error || outcome?.body?.message || 'Control tool invocation failed');
    error.status = outcome?.status || 500;
    throw error;
  }
  return outcome.body?.result ?? null;
}

function pageOffset(pageToken) {
  if (!pageToken) return 0;
  try {
    const value = Number(Buffer.from(String(pageToken), 'base64url').toString('utf8'));
    if (!Number.isSafeInteger(value) || value < 0 || value > 500) throw new Error('Invalid page token');
    return value;
  } catch {
    throw Object.assign(new Error('Invalid pageToken'), { status: 400 });
  }
}

export function buildA2AAgentCard(req) {
  const configuredUrl = String(process.env.A2A_PUBLIC_URL || '').trim();
  const origin = configuredUrl || `${req.protocol}://${req.get('host')}`;
  const endpoint = new URL('/api/control/v1/a2a', origin).toString();
  return {
    name: 'Nexora AI Browser Agent',
    description: 'Tenant-isolated browser automation and workflow orchestration agent.',
    version: '1.0.0',
    supportedInterfaces: [
      { url: endpoint, protocolBinding: 'JSONRPC', protocolVersion: '1.0' },
    ],
    capabilities: {
      streaming: false,
      pushNotifications: false,
      extendedAgentCard: false,
    },
    defaultInputModes: ['text/plain', 'application/json'],
    defaultOutputModes: ['text/plain', 'application/json'],
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer' },
      tenantToken: { type: 'apiKey', in: 'header', name: 'X-Nexora-Tenant-Token' },
    },
    security: [{ bearerAuth: [], tenantToken: [] }],
    'x-nexora-tenant-token-header': 'X-Nexora-Tenant-Token',
    skills: [
      { id: 'browser-automation', name: 'Browser automation', description: 'Navigate, inspect and operate browser sessions with tenant and task isolation.', tags: ['browser', 'automation', 'research'] },
      { id: 'workflow-orchestration', name: 'Workflow orchestration', description: 'Plan and execute dependency-aware multi-step objectives with evidence and review gates.', tags: ['planning', 'orchestration', 'qa'] },
      { id: 'business-intelligence', name: 'Business intelligence', description: 'Run client, revenue and opportunity intelligence workflows.', tags: ['business', 'research', 'intelligence'] },
      { id: 'website-creative-workflows', name: 'Website and creative workflows', description: 'Prepare website and creative deliverables for preview, QA and approval.', tags: ['website', 'creative', 'preview'] },
    ],
  };
}

export function registerA2ARoutes(router, { controlAuthMiddleware, tenantContextMiddleware }) {
  if (!router || typeof router.post !== 'function') throw new TypeError('A2A routes require an Express router');
  if (typeof controlAuthMiddleware !== 'function' || typeof tenantContextMiddleware !== 'function') {
    throw new TypeError('A2A routes require Control authentication and tenant middleware');
  }

  router.get('/a2a/agent-card', (req, res) => {
    const card = buildA2AAgentCard(req);
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.setHeader('ETag', `"${createHash('sha256').update(JSON.stringify(card)).digest('hex')}"`);
    return res.json(card);
  });

  router.post('/a2a', controlAuthMiddleware, tenantContextMiddleware, async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const id = body.id ?? null;
    if (body.jsonrpc !== '2.0' || (typeof id !== 'string' && typeof id !== 'number') || !String(body.method || '')) {
      return rpcError(res, id, -32600, 'Invalid JSON-RPC request');
    }

    const methodAliases = {
      'message/send': 'SendMessage',
      'tasks/get': 'GetTask',
      'tasks/list': 'ListTasks',
      'tasks/cancel': 'CancelTask',
    };
    const method = methodAliases[body.method] || body.method;
    const identity = req.nexoraTenant || {
      tenantId: LEGACY_TENANT,
      operatorId: req.controlAuth?.operatorId || 'control-operator',
    };
    const tenantId = identity.tenantId || LEGACY_TENANT;
    const baseOperator = identity.operatorId || req.controlAuth?.operatorId || 'control-operator';
    const operatorId = tenantId === LEGACY_TENANT ? baseOperator : `${baseOperator}:${tenantId}`;
    const params = body.params && typeof body.params === 'object' ? body.params : {};

    const invoke = async (toolName, args, requestKey, action) => unwrap(await invokeControlTool({
      toolName,
      args,
      operatorId,
      tenantId,
      idempotencyKey: requestKey ? deriveIdempotencyKey(tenantId, requestKey, action) : null,
      requestId: String(id),
      source: 'a2a',
    }));

    try {
      if (method === 'SendMessage') {
        const message = params.message && typeof params.message === 'object' ? params.message : {};
        if (message.role && !['ROLE_USER', 'user'].includes(message.role)) {
          return rpcError(res, id, -32602, 'Message role must be ROLE_USER');
        }
        if (body.method === 'SendMessage' && (!message.messageId || typeof message.messageId !== 'string')) {
          return rpcError(res, id, -32602, 'message.messageId is required');
        }
        const goal = extractText(message);
        if (!goal || goal.length > MAX_GOAL_LENGTH) {
          return rpcError(res, id, -32602, `message.parts must contain text and be at most ${MAX_GOAL_LENGTH} characters`);
        }
        const requestKey = String(req.get('Idempotency-Key') || id).trim();
        if (!requestKey || requestKey.length > 256) {
          return rpcError(res, id, -32600, 'A valid Idempotency-Key or JSON-RPC id is required');
        }

        let task;
        let contextId;
        if (message.taskId) {
          if (typeof message.taskId !== 'string' || message.taskId.length > MAX_CONTEXT_ID_LENGTH) {
            return rpcError(res, id, -32602, 'Invalid message.taskId');
          }
          const existing = await invoke('agent.get_task', { taskId: message.taskId }, null, 'get-existing');
          task = existing?.task;
          if (!task) return rpcError(res, id, -32004, 'Task not found');
          if (existing.latestRun && ['running', 'awaiting_approval'].includes(String(existing.latestRun.status).toLowerCase())) {
            return rpcError(res, id, -32009, 'Task already has an active run');
          }
          const metadata = parseMetadata(task);
          contextId = metadata.a2aContextId || metadata.contextId || task.id;
          if (message.contextId && message.contextId !== contextId) {
            return rpcError(res, id, -32602, 'message.contextId does not match the task context');
          }
          const updatedGoal = `${task.goal}\n\nFollow-up instruction: ${goal}`;
          if (updatedGoal.length > 16_000) return rpcError(res, id, -32602, 'Combined task goal exceeds the 16,000 character limit');
          const updated = await invoke('agent.update_task', { taskId: task.id, goal: updatedGoal }, requestKey, 'update');
          task = updated?.task || { ...task, goal: updatedGoal };
        } else {
          contextId = message.contextId || randomUUID();
          if (typeof contextId !== 'string' || !contextId.trim() || contextId.length > MAX_CONTEXT_ID_LENGTH) {
            return rpcError(res, id, -32602, 'Invalid message.contextId');
          }
          const requestedName = String(params.name || `A2A task: ${goal.slice(0, 72)}`).trim();
          const created = await invoke('agent.create_task', {
            name: requestedName.slice(0, 120),
            goal,
            metadata: { protocol: 'a2a', a2aContextId: contextId },
          }, requestKey, 'create');
          task = created?.task;
          if (!task?.id) return rpcError(res, id, -32603, 'Task creation returned no task id');
        }

        const run = await invoke('agent.run_task', { taskId: task.id }, requestKey, 'run');
        const responseTask = taskFromRecord(
          { ...task, status: 'running', metadata_json: task.metadata_json || JSON.stringify({ protocol: 'a2a', a2aContextId: contextId }) },
          { id: run?.runId || 'pending', task_id: task.id, status: run?.status || 'running', started_at: new Date().toISOString() },
        );
        return res.status(200).json({ jsonrpc: '2.0', id, result: { task: responseTask } });
      }

      if (method === 'GetTask') {
        const taskId = params.id || params.taskId;
        if (typeof taskId !== 'string' || !taskId.trim() || taskId.length > MAX_CONTEXT_ID_LENGTH) {
          return rpcError(res, id, -32602, 'GetTask requires a valid task id in params.id');
        }
        const result = await invoke('agent.get_task', { taskId }, null, 'get');
        if (!result?.task) return rpcError(res, id, -32004, 'Task not found');
        return res.status(200).json({ jsonrpc: '2.0', id, result: taskFromRecord(result.task, result.latestRun) });
      }

      if (method === 'CancelTask') {
        const taskId = params.id || params.taskId;
        if (typeof taskId !== 'string' || !taskId.trim() || taskId.length > MAX_CONTEXT_ID_LENGTH) return rpcError(res, id, -32602, 'CancelTask requires a valid task id in params.id');
        const cancelKey = String(req.get('Idempotency-Key') || id);
        const cancellation = await invoke('agent.cancel_task', { taskId }, cancelKey, 'cancel');
        const snapshot = await invoke('agent.get_task', { taskId }, null, 'get-after-cancel');
        if (!snapshot || !snapshot.task) return rpcError(res, id, -32004, 'Task not found');
        const task = taskFromRecord(snapshot.task, snapshot.latestRun);
        if (cancellation && cancellation.cancelRequested) task.status.message = { messageId: randomUUID(), contextId: task.contextId, taskId: task.id, role: 'ROLE_AGENT', parts: [{ text: 'Cancellation requested. The active operation will stop at its next cooperative checkpoint.' }] };
        return res.status(200).json({ jsonrpc: '2.0', id, result: { task } });
      }

      if (method === 'ListTasks') {
        const pageSize = Math.min(MAX_TASK_PAGE, Math.max(1, Number(params.pageSize) || 50));
        let offset;
        try { offset = pageOffset(params.pageToken); }
        catch (error) { return rpcError(res, id, -32602, error.message); }
        const result = await invoke('agent.list_tasks', { limit: 500 }, null, 'list');
        let list = Array.isArray(result?.tasks) ? result.tasks : [];
        if (params.contextId) {
          list = list.filter(({ task }) => {
            const metadata = parseMetadata(task);
            return (metadata.a2aContextId || metadata.contextId || task.id) === params.contextId;
          });
        }
        if (params.status) {
          list = list.filter(({ task, latestRun }) => taskState(latestRun?.status || task.status) === params.status);
        }
        const totalSize = list.length;
        const page = list.slice(offset, offset + pageSize);
        const nextOffset = offset + page.length;
        const nextPageToken = nextOffset < totalSize ? Buffer.from(String(nextOffset)).toString('base64url') : '';
        return res.status(200).json({
          jsonrpc: '2.0',
          id,
          result: {
            tasks: page.map(({ task, latestRun }) => taskFromRecord(task, latestRun)),
            nextPageToken,
            pageSize,
            totalSize,
          },
        });
      }

      return rpcError(res, id, -32601, `Method not found or not supported: ${String(body.method)}`);
    } catch (error) {
      const code = error.status === 403 ? -32003 : error.status === 404 ? -32004 : error.status === 409 ? -32009 : -32603;
      return rpcError(res, id, code, error.message || 'A2A request failed');
    }
  });

  return router;
}
