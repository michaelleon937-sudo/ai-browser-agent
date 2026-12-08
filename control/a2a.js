// control/a2a.js
// A2A JSON-RPC adapter. All task mutations are delegated through the
// existing Control invocation path so policy, tenant scoping, audit and
// idempotency remain authoritative.

import { createHash } from 'node:crypto';
import { invokeControlTool } from './invoke.js';
import { LEGACY_TENANT } from '../database/index.js';

const PROTOCOL_VERSION = '0.3.0';
const MAX_GOAL_LENGTH = 8_000;
const MAX_CONTEXT_ID_LENGTH = 128;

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

function extractText(message, params) {
  if (typeof params?.goal === 'string') return params.goal.trim();
  if (typeof message?.text === 'string') return message.text.trim();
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
  if (['queued', 'pending', 'submitted', 'created'].includes(value)) return 'submitted';
  if (['running', 'in_progress', 'processing', 'retrying'].includes(value)) return 'working';
  if (['awaiting_approval', 'blocked', 'input_required'].includes(value)) return 'input-required';
  if (['completed', 'complete', 'succeeded', 'success'].includes(value)) return 'completed';
  if (['cancelled', 'canceled'].includes(value)) return 'canceled';
  if (['failed', 'error'].includes(value)) return 'failed';
  return 'working';
}

function taskFromRun(run) {
  const state = taskState(run.status);
  const status = {
    state,
    timestamp: run.updated_at || run.finished_at || run.started_at || new Date().toISOString(),
  };
  if (state === 'failed' && run.error) {
    status.message = { role: 'agent', parts: [{ kind: 'text', text: String(run.error).slice(0, 2_000) }] };
  }

  const task = {
    id: String(run.id),
    contextId: String(run.task_id || ''),
    status,
    artifacts: [],
  };

  const rawResult = run.result_json ?? run.result ?? run.output;
  if (rawResult != null) {
    let text;
    try {
      const parsed = typeof rawResult === 'string' ? JSON.parse(rawResult) : rawResult;
      text = typeof parsed === 'string' ? parsed : JSON.stringify(parsed);
    } catch {
      text = String(rawResult);
    }
    if (text) {
      task.artifacts.push({
        artifactId: `run-${run.id}-result`,
        name: 'Run result',
        parts: [{ kind: 'text', text: text.slice(0, 30_000) }],
      });
    }
  }
  return task;
}

function unwrap(outcome) {
  if (!outcome?.ok || outcome.status >= 400) {
    const error = new Error(outcome?.body?.error || outcome?.body?.message || 'Control tool invocation failed');
    error.status = outcome?.status || 500;
    throw error;
  }
  return outcome.body?.result ?? null;
}

export function registerA2ARoutes(router, { controlAuthMiddleware, tenantContextMiddleware }) {
  if (!router || typeof router.post !== 'function') throw new TypeError('A2A routes require an Express router');
  if (typeof controlAuthMiddleware !== 'function' || typeof tenantContextMiddleware !== 'function') {
    throw new TypeError('A2A routes require Control authentication and tenant middleware');
  }

  router.get('/a2a/agent-card', (req, res) => {
    const configuredUrl = String(process.env.A2A_PUBLIC_URL || '').trim();
    const origin = configuredUrl || `${req.protocol}://${req.get('host')}`;
    const endpoint = new URL('/api/control/v1/a2a', origin).toString();
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.json({
      name: 'Nexora AI Browser Agent',
      description: 'Tenant-isolated browser automation and workflow orchestration agent.',
      version: '1.0.0',
      protocolVersion: PROTOCOL_VERSION,
      url: endpoint,
      preferredTransport: 'JSONRPC',
      capabilities: {
        streaming: false,
        pushNotifications: false,
        stateTransitionHistory: true,
      },
      defaultInputModes: ['text/plain', 'application/json'],
      defaultOutputModes: ['text/plain', 'application/json'],
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer' },
        tenantToken: { type: 'apiKey', in: 'header', name: 'X-Nexora-Tenant-Token' },
      },
      security: [{ bearerAuth: [] }],
      'x-nexora-tenant-token-header': 'X-Nexora-Tenant-Token',
      skills: [
        { id: 'browser-automation', name: 'Browser automation', description: 'Navigate, inspect and operate browser sessions with tenant and task isolation.' },
        { id: 'workflow-orchestration', name: 'Workflow orchestration', description: 'Plan and execute dependency-aware multi-step objectives with evidence and review gates.' },
        { id: 'business-intelligence', name: 'Business intelligence', description: 'Run client, revenue and opportunity intelligence workflows.' },
        { id: 'website-creative-workflows', name: 'Website and creative workflows', description: 'Prepare website and creative deliverables for preview, QA and approval.' },
      ],
    });
  });

  router.post('/a2a', controlAuthMiddleware, tenantContextMiddleware, async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const id = body.id ?? null;
    if (body.jsonrpc !== '2.0' || (typeof id !== 'string' && typeof id !== 'number') || !String(body.method || '')) {
      return rpcError(res, id, -32600, 'Invalid JSON-RPC request');
    }

    const identity = req.nexoraTenant || {
      tenantId: LEGACY_TENANT,
      operatorId: req.controlAuth?.operatorId || 'control-operator',
    };
    const tenantId = identity.tenantId || LEGACY_TENANT;
    const baseOperator = identity.operatorId || req.controlAuth?.operatorId || 'control-operator';
    const operatorId = tenantId === LEGACY_TENANT ? baseOperator : `${baseOperator}:${tenantId}`;
    const params = body.params && typeof body.params === 'object' ? body.params : {};

    try {
      if (body.method === 'message/send') {
        const message = params.message && typeof params.message === 'object' ? params.message : {};
        if (message.role && message.role !== 'user') {
          return rpcError(res, id, -32602, 'A2A message role must be user');
        }
        const goal = extractText(message, params);
        if (!goal || goal.length > MAX_GOAL_LENGTH) {
          return rpcError(res, id, -32602, `Message text is required and must be at most ${MAX_GOAL_LENGTH} characters`);
        }

        const requestKey = String(req.get('Idempotency-Key') || id).trim();
        if (!requestKey || requestKey.length > 256) {
          return rpcError(res, id, -32600, 'A valid Idempotency-Key or JSON-RPC id is required');
        }

        const contextId = message.contextId || params.contextId || null;
        if (contextId != null && (typeof contextId !== 'string' || !contextId.trim() || contextId.length > MAX_CONTEXT_ID_LENGTH)) {
          return rpcError(res, id, -32602, 'Invalid contextId');
        }

        let taskId = contextId;
        if (!taskId) {
          const requestedName = String(params.name || message.name || `A2A task: ${goal.slice(0, 72)}`).trim();
          const createResult = unwrap(await invokeControlTool({
            toolName: 'agent.create_task',
            args: {
              name: requestedName.slice(0, 120),
              goal,
              metadata: { protocol: 'a2a' },
            },
            operatorId,
            tenantId,
            idempotencyKey: deriveIdempotencyKey(tenantId, requestKey, 'create'),
            requestId: String(id),
            source: 'a2a',
          }));
          taskId = createResult?.task?.id || createResult?.taskId;
          if (!taskId) return rpcError(res, id, -32603, 'Task creation returned no task id');
        }

        const runResult = unwrap(await invokeControlTool({
          toolName: 'agent.run_task',
          args: { taskId },
          operatorId,
          tenantId,
          idempotencyKey: deriveIdempotencyKey(tenantId, requestKey, 'run'),
          requestId: String(id),
          source: 'a2a',
        }));
        const runId = runResult?.runId || runResult?.run?.id;
        if (!runId) return rpcError(res, id, -32603, 'Task execution returned no run id', { contextId: taskId });
        return res.status(200).json({
          jsonrpc: '2.0',
          id,
          result: {
            id: String(runId),
            contextId: String(taskId),
            status: {
              state: taskState(runResult.status || 'running'),
              timestamp: new Date().toISOString(),
            },
            artifacts: [],
          },
        });
      }

      if (body.method === 'tasks/get') {
        const runId = params.id || params.taskId;
        if (typeof runId !== 'string' || !runId.trim() || runId.length > MAX_CONTEXT_ID_LENGTH) {
          return rpcError(res, id, -32602, 'tasks/get requires a valid run id in params.id');
        }
        const result = unwrap(await invokeControlTool({
          toolName: 'agent.get_run',
          args: { runId },
          operatorId,
          tenantId,
          idempotencyKey: null,
          requestId: String(id),
          source: 'a2a',
        }));
        if (!result?.run) return rpcError(res, id, -32004, 'Task run not found');
        return res.status(200).json({ jsonrpc: '2.0', id, result: taskFromRun(result.run) });
      }

      return rpcError(res, id, -32601, `Method not found: ${String(body.method)}`);
    } catch (error) {
      const code = error.status === 403 ? -32003 : error.status === 404 ? -32004 : -32603;
      return rpcError(res, id, code, error.message || 'A2A request failed');
    }
  });

  return router;
}
