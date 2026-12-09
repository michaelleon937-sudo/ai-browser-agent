// control/tools/agent.js
// Adapters over existing tasks/runs/steps/errors/runAgent. Does not reimplement the loop.

import { tasks, runs, steps, errors as dbErrors, notifications, getDb, repairSessions, agentMessages } from '../../database/index.js';
import { runAgent, cancelRun } from '../../agent/index.js';
import { isSchedulerRunning } from '../../scheduler/index.js';
import { config } from '../../config/index.js';
import { getOrCreateSession, incrementAttempt, canRetry, REPAIR_STATES } from '../repair.js';
import { listWorkspaceFiles, readWorkspaceFile, writeWorkspaceFile, searchWorkspaceFiles, runWorkspaceCheck } from '../../agent/workspace/index.js';

export async function createTask(args = {}) {
  const { name, goal, cronExpression, timezone, metadata } = args;
  if (!name || !goal) {
    const err = new Error('name and goal are required');
    err.status = 400;
    throw err;
  }
  const task = tasks.create({ name, goal, cronExpression, timezone, metadata });
  return { ok: true, task };
}

export async function getTask(args = {}) {
  const task = tasks.get(args.taskId || args.id);
  if (!task) {
    const err = new Error('task not found');
    err.status = 404;
    throw err;
  }
  const latestRun = runs.listForTask(task.id, { limit: 1 })[0] || null;
  return { ok: true, task, latestRun };
}

export async function updateTask(args = {}) {
  const taskId = args.taskId || args.id;
  const task = tasks.get(taskId);
  if (!task) {
    const err = new Error('task not found');
    err.status = 404;
    throw err;
  }
  if (typeof args.goal !== 'string' || !args.goal.trim()) {
    const err = new Error('goal is required');
    err.status = 400;
    throw err;
  }
  const updated = tasks.update(task.id, { goal: args.goal.trim() });
  return { ok: true, task: updated };
}

export async function listTasks(args = {}) {
  const limit = Math.min(500, Math.max(1, Number(args.limit) || 100));
  const list = tasks.list({ limit });
  return {
    ok: true,
    totalSize: list.length,
    tasks: list.map((task) => ({
      task,
      latestRun: runs.listForTask(task.id, { limit: 1 })[0] || null,
    })),
  };
}

export async function runTask(args = {}) {
  const taskId = args.taskId || args.id;
  const task = tasks.get(taskId);
  if (!task) {
    const err = new Error('task not found');
    err.status = 404;
    throw err;
  }
  const run = runs.start({ taskId: task.id });
  runAgent({ taskId: task.id, runId: run.id }).catch((err) => {
    console.error('[control] runAgent failed:', err?.message || err);
  });
  return { ok: true, started: true, runId: run.id, taskId: task.id, status: run.status };
}

export async function cancelTask(args = {}) {
  const taskId = args.taskId || args.id;
  const task = tasks.get(taskId);
  if (!task) { const err = new Error('task not found'); err.status = 404; throw err; }
  const latestRun = runs.listForTask(task.id, { limit: 1 })[0] || null;
  if (!latestRun) return { ok: true, cancelRequested: false, reason: 'no_run', taskId: task.id, status: task.status };
  if (['success', 'failed', 'cancelled'].includes(String(latestRun.status).toLowerCase())) return { ok: true, cancelRequested: false, taskId: task.id, runId: latestRun.id, status: latestRun.status };
  const result = cancelRun(latestRun.id);
  if (!result.cancelled) { const err = new Error('run is not active in this process and cannot be cancelled here'); err.status = 409; err.code = 'RUN_NOT_ACTIVE'; throw err; }
  return { ok: true, cancelRequested: true, taskId: task.id, runId: latestRun.id, status: 'cancellation_requested' };
}

export async function getRun(args = {}) {
  const run = runs.get(args.runId || args.id);
  if (!run) {
    const err = new Error('run not found');
    err.status = 404;
    throw err;
  }
  return { ok: true, run };
}

export async function getLogs(args = {}) {
  const runId = args.runId || args.id;
  const run = runs.get(runId);
  if (!run) {
    const err = new Error('run not found');
    err.status = 404;
    throw err;
  }
  const listForRun = typeof notifications.listForRun === 'function'
    ? notifications.listForRun({ runId, limit: 50 })
    : [];
  return {
    ok: true,
    runId,
    steps: steps.listForRun(runId),
    errors: dbErrors.listRecent({ limit: 200 }).filter((e) => e.run_id === runId),
    notifications: listForRun,
  };
}

export async function retryRun(args = {}) {
  const failed = runs.get(args.runId || args.id);
  if (!failed) {
    const err = new Error('run not found');
    err.status = 404;
    throw err;
  }
  if (failed.status !== 'failed') {
    const err = new Error(`run ${failed.id} is not failed (status=${failed.status})`);
    err.status = 400;
    throw err;
  }
  const session = getOrCreateSession({
    taskId: failed.task_id,
    initialRunId: failed.id,
    maxAttempts: config.control?.maxRepairAttempts,
  });
  if (!canRetry(session)) {
    const err = new Error(`repair session ${session.id} cannot retry (state=${session.state}, attempts=${session.attempt_count}/${session.max_attempts})`);
    err.status = 403;
    throw err;
  }
  incrementAttempt(session.id);
  const run = runs.start({ taskId: failed.task_id });
  repairSessions.update(session.id, {
    currentRunId: run.id,
    state: REPAIR_STATES.RETRYING,
  });
  runAgent({ taskId: failed.task_id, runId: run.id }).catch((err) => {
    console.error('[control] retry runAgent failed:', err?.message || err);
  });
  return {
    ok: true,
    started: true,
    runId: run.id,
    taskId: failed.task_id,
    repairSessionId: session.id,
    attemptCount: (session.attempt_count || 0) + 1,
    maxAttempts: session.max_attempts,
  };
}

export async function healthCheck() {
  let databaseOk = false;
  try {
    getDb().prepare('SELECT 1 AS ok').get();
    databaseOk = true;
  } catch {
    databaseOk = false;
  }
  const latest = runs.listRecent({ limit: 1 })[0] || null;
  return {
    ok: databaseOk,
    process: { uptime: process.uptime(), pid: process.pid, node: process.version },
    database: { ok: databaseOk, path: config.database.path },
    scheduler: { running: isSchedulerRunning() },
    latestRun: latest ? { id: latest.id, taskId: latest.task_id, status: latest.status, startedAt: latest.started_at } : null,
  };
}

export const agentTools = {
  'agent.create_task': createTask,
  'agent.update_task': updateTask,
  'agent.list_tasks': listTasks,
  'agent.run_task': runTask,
  'agent.cancel_task': cancelTask,
  'agent.get_task': getTask,
  'agent.get_run': getRun,
  'agent.get_logs': getLogs,
  'agent.retry_run': retryRun,
  'agent.health_check': healthCheck,
  'agent.message_send': sendAgentMessage,
  'agent.message_inbox': listAgentInbox,
  'agent.message_outbox': listAgentOutbox,
  'agent.message_ack': acknowledgeAgentMessage,
  'workspace.list_files': (args = {}) => listWorkspaceFiles(args),
  'workspace.read_file': (args = {}) => readWorkspaceFile(args),
  'workspace.search_files': (args = {}) => searchWorkspaceFiles(args),
  'workspace.write_file': (args = {}) => {
    if (args.approved !== true) { const err = new Error('workspace.write_file requires explicit approval (approved=true)'); err.status = 403; err.code = 'APPROVAL_REQUIRED'; throw err; }
    return writeWorkspaceFile(args);
  },
  'workspace.run_check': async (args = {}) => {
    if (args.approved !== true) { const err = new Error('workspace.run_check requires explicit approval (approved=true)'); err.status = 403; err.code = 'APPROVAL_REQUIRED'; throw err; }
    return { ...(await runWorkspaceCheck(args)), approvalRequired: true };
  },
};

// Durable agent-to-agent coordination. Messages are data only: receipt never
// invokes a tool or executes instructions. All operations use the caller's
// tenant-partitioned database and pass through the shared Control gateway.
export async function sendAgentMessage(args = {}) {
  const message = agentMessages.sendMessage({
    senderAgentId: args.senderAgentId,
    recipientAgentId: args.recipientAgentId,
    messageType: args.messageType,
    subject: args.subject,
    payload: args.payload,
    correlationId: args.correlationId,
    idempotencyKey: args.idempotencyKey,
  });
  return { ok: true, message };
}

export async function listAgentInbox(args = {}) {
  const messages = agentMessages.listInbox({
    agentId: args.agentId,
    status: args.status || 'PENDING',
    limit: args.limit,
  });
  return { ok: true, messages, count: messages.length };
}

export async function listAgentOutbox(args = {}) {
  const messages = agentMessages.listOutbox({ agentId: args.agentId, limit: args.limit });
  return { ok: true, messages, count: messages.length };
}

export async function acknowledgeAgentMessage(args = {}) {
  const message = agentMessages.acknowledge({ messageId: args.messageId, agentId: args.agentId });
  if (!message) {
    const err = new Error('message not found in this agent inbox');
    err.status = 404;
    throw err;
  }
  return { ok: true, message };
}
