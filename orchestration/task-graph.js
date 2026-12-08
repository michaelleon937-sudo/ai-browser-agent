// Bounded dependency-aware task graph runner with retries, cancellation,
// independent task parallelism, and durable checkpoint hooks.

const TERMINAL = new Set(['success', 'failed', 'blocked', 'cancelled', 'awaiting_approval']);

export function validateTaskGraph(tasks = []) {
  if (!Array.isArray(tasks) || tasks.length === 0) return { ok: false, reason: 'task graph is empty' };
  const byId = new Map();
  for (const task of tasks) {
    const id = String(task?.id || '').trim();
    if (!id) return { ok: false, reason: 'every task requires an id' };
    if (byId.has(id)) return { ok: false, reason: `duplicate task id: ${id}` };
    byId.set(id, task);
  }
  const indegree = new Map([...byId.keys()].map((id) => [id, 0]));
  const dependents = new Map([...byId.keys()].map((id) => [id, []]));
  for (const [id, task] of byId) {
    const dependencies = [...new Set(task.dependsOn || [])];
    if (dependencies.includes(id)) return { ok: false, reason: `task cannot depend on itself: ${id}` };
    for (const dependency of dependencies) {
      if (!byId.has(dependency)) return { ok: false, reason: `missing dependency ${dependency} for ${id}` };
      indegree.set(id, indegree.get(id) + 1);
      dependents.get(dependency).push(id);
    }
  }
  const queue = [...indegree].filter(([, degree]) => degree === 0).map(([id]) => id);
  let visited = 0;
  while (queue.length) {
    const id = queue.shift();
    visited++;
    for (const next of dependents.get(id)) {
      indegree.set(next, indegree.get(next) - 1);
      if (indegree.get(next) === 0) queue.push(next);
    }
  }
  if (visited !== byId.size) return { ok: false, reason: 'task graph contains a dependency cycle' };
  return { ok: true, taskCount: byId.size };
}

function waitForRetry(delayMs, signal) {
  if (!Number.isFinite(delayMs) || delayMs <= 0 || signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    let timer;
    const finish = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', finish);
      resolve();
    };
    timer = setTimeout(finish, delayMs);
    signal?.addEventListener('abort', finish, { once: true });
  });
}

export async function runTaskGraph({
  tasks = [], execute,
  concurrency = 3,
  maxRetries = 0,
  retryBaseDelayMs = 250,
  retryMaxDelayMs = 5000,
  agentConcurrency = {},
  resumeFrom = null,
  approvedTaskIds = [],
  signal,
  onEvent,
  onCheckpoint,
} = {}) {
  const validation = validateTaskGraph(tasks);
  if (!validation.ok) throw new Error(validation.reason);
  if (typeof execute !== 'function') throw new Error('task graph execute handler is required');
  const limit = Math.max(1, Math.min(16, Math.floor(Number(concurrency) || 1)));
  const retries = Math.max(0, Math.min(3, Math.floor(Number(maxRetries) || 0)));
  const baseRetryDelayMs = Math.max(0, Math.min(10000, Math.floor(Number(retryBaseDelayMs) || 0)));
  const maxRetryDelay = Math.max(baseRetryDelayMs, Math.min(30000, Math.floor(Number(retryMaxDelayMs) || baseRetryDelayMs)));
  const startedAt = new Date().toISOString();
  const nodes = tasks.map((task) => ({ ...task, dependsOn: [...new Set(task.dependsOn || [])] }));
  const approved = new Set(approvedTaskIds || []);
  const savedTasks = new Map((resumeFrom?.tasks || []).map((task) => [task.id, task]));
  const state = new Map(nodes.map((task) => {
    const saved = savedTasks.get(task.id);
    const completed = saved?.status === 'success';
    const waitingForApproval = saved?.status === 'awaiting_approval' && !approved.has(task.id);
    return [task.id, {
      id: task.id,
      status: completed ? 'success' : waitingForApproval ? 'awaiting_approval' : 'pending',
      attempts: Number(saved?.attempts) || 0,
      result: completed ? saved.result : null,
      error: waitingForApproval ? saved.error : null,
      agentId: task.agentId || saved?.agentId || null,
      resumed: Boolean(saved),
    }];
  }));
  const active = new Map();
  const activeByAgent = new Map();
  let checkpointQueue = Promise.resolve();

  const snapshot = () => ({
    version: 1,
    startedAt,
    updatedAt: new Date().toISOString(),
    concurrency: limit,
    maxRetries: retries,
    tasks: nodes.map((task) => ({ ...state.get(task.id) })),
  });
  const checkpoint = () => {
    if (typeof onCheckpoint !== 'function') return Promise.resolve();
    const current = snapshot();
    checkpointQueue = checkpointQueue.then(() => onCheckpoint(current));
    return checkpointQueue;
  };
  const emit = (event) => {
    if (typeof onEvent === 'function') {
      try { onEvent({ at: new Date().toISOString(), ...event }); } catch { /* telemetry cannot break execution */ }
    }
  };
  const setState = async (id, patch) => {
    state.set(id, { ...state.get(id), ...patch, updatedAt: new Date().toISOString() });
    emit({ type: 'task_state', taskId: id, status: state.get(id).status, attempts: state.get(id).attempts });
    await checkpoint();
  };

  const runNode = async (task) => {
    for (let attempt = 1; attempt <= retries + 1; attempt++) {
      if (signal?.aborted) {
        await setState(task.id, { status: 'cancelled', error: 'execution cancelled' });
        return;
      }
      await setState(task.id, { status: 'running', attempts: attempt, error: null });
      const dependencies = Object.fromEntries(task.dependsOn.map((id) => [id, state.get(id)?.result]));
      try {
        const result = await execute(task, { dependencies, attempt, signal });
        if (result && result.ok === false) {
          const error = new Error(result.error || result.reason || 'task executor returned ok=false');
          error.retryable = result.retryable === true;
          throw error;
        }
        await setState(task.id, { status: 'success', result, error: null });
        return;
      } catch (error) {
        if (error?.code === 'AGENT_APPROVAL_REQUIRED' || error?.requiresHumanApproval === true) {
          await setState(task.id, { status: 'awaiting_approval', error: String(error?.message || error) });
          return;
        }
        const retryable = error?.retryable === true || error?.code === 'AGENT_BUSY';
        if (!signal?.aborted && attempt <= retries && retryable) {
          await setState(task.id, { status: 'retrying', error: String(error?.message || error) });
          const delayMs = Math.min(maxRetryDelay, baseRetryDelayMs * (2 ** (attempt - 1)));
          await waitForRetry(delayMs, signal);
          continue;
        }
        await setState(task.id, {
          status: signal?.aborted ? 'cancelled' : 'failed',
          error: String(error?.message || error),
        });
        return;
      }
    }
  };

  await checkpoint();
  while (nodes.some((task) => !TERMINAL.has(state.get(task.id).status)) || active.size) {
    if (signal?.aborted) {
      for (const task of nodes) {
        if (state.get(task.id).status === 'pending') await setState(task.id, { status: 'cancelled', error: 'execution cancelled' });
      }
    }

    let scheduled = false;
    if (!signal?.aborted) {
      for (const task of nodes) {
        if (active.size >= limit) break;
        if (state.get(task.id).status !== 'pending') continue;
        const dependencyStates = task.dependsOn.map((id) => state.get(id));
        if (dependencyStates.some((dependency) => TERMINAL.has(dependency.status) && dependency.status !== 'success')) {
          await setState(task.id, { status: 'blocked', error: 'dependency did not complete successfully' });
          continue;
        }
        if (!dependencyStates.every((dependency) => dependency.status === 'success')) continue;
        scheduled = true;
        const agentId = task.agentId || null;
        const agentLimit = agentId ? Math.max(1, Math.floor(Number(agentConcurrency[agentId]) || limit)) : limit;
        if (agentId && (activeByAgent.get(agentId) || 0) >= agentLimit) continue;
        if (agentId) activeByAgent.set(agentId, (activeByAgent.get(agentId) || 0) + 1);
        const promise = runNode(task).finally(() => {
          active.delete(task.id);
          if (agentId) activeByAgent.set(agentId, Math.max(0, (activeByAgent.get(agentId) || 1) - 1));
        });
        active.set(task.id, promise);
      }
    }

    if (active.size) {
      await Promise.race(active.values());
      continue;
    }
    const pending = nodes.filter((task) => state.get(task.id).status === 'pending');
    if (pending.length && !scheduled) {
      for (const task of pending) await setState(task.id, { status: 'blocked', error: 'no runnable dependency path remains' });
    }
    if (!pending.length) break;
  }

  await checkpointQueue;
  const taskResults = nodes.map((task) => ({ ...state.get(task.id) }));
  const counts = Object.fromEntries(['success', 'failed', 'blocked', 'cancelled', 'awaiting_approval'].map((status) => [status, taskResults.filter((task) => task.status === status).length]));
  return {
    ok: counts.failed === 0 && counts.blocked === 0 && counts.cancelled === 0 && counts.awaiting_approval === 0 && counts.success > 0,
    startedAt,
    finishedAt: new Date().toISOString(),
    validation,
    concurrency: limit,
    counts,
    tasks: taskResults,
  };
}
