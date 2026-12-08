import { describe, it, expect } from 'vitest';
import { runTaskGraph, validateTaskGraph } from '../../orchestration/task-graph.js';

describe('bounded task graph scheduler', () => {
  it('rejects missing dependencies, duplicate IDs, and cycles', () => {
    expect(validateTaskGraph([{ id: 'a', dependsOn: ['missing'] }]).ok).toBe(false);
    expect(validateTaskGraph([{ id: 'a' }, { id: 'a' }]).ok).toBe(false);
    expect(validateTaskGraph([{ id: 'a', dependsOn: ['b'] }, { id: 'b', dependsOn: ['a'] }]).reason).toMatch(/cycle/);
  });

  it('runs independent tasks concurrently and respects dependencies', async () => {
    let active = 0;
    let peak = 0;
    const result = await runTaskGraph({
      tasks: [
        { id: 'a' }, { id: 'b' }, { id: 'c', dependsOn: ['a', 'b'] },
      ],
      concurrency: 2,
      execute: async (task, { dependencies }) => {
        active++;
        peak = Math.max(peak, active);
        await new Promise((resolve) => setTimeout(resolve, 10));
        active--;
        if (task.id === 'c') expect(Object.keys(dependencies)).toEqual(['a', 'b']);
        return { value: task.id };
      },
    });
    expect(peak).toBe(2);
    expect(result.ok).toBe(true);
    expect(result.counts).toEqual({ success: 3, failed: 0, blocked: 0, cancelled: 0, awaiting_approval: 0 });
  });

  it('blocks descendants after a failed dependency but continues independent work', async () => {
    const result = await runTaskGraph({
      tasks: [{ id: 'a' }, { id: 'b', dependsOn: ['a'] }, { id: 'c' }],
      execute: async (task) => {
        if (task.id === 'a') throw new Error('root failure');
        return { ok: true };
      },
    });
    expect(result.counts).toEqual({ success: 1, failed: 1, blocked: 1, cancelled: 0, awaiting_approval: 0 });
    expect(result.tasks.find((task) => task.id === 'b').status).toBe('blocked');
  });

  it('retries only explicitly retryable errors with bounded exponential backoff', async () => {
    let calls = 0;
    const attemptTimes = [];
    const result = await runTaskGraph({
      tasks: [{ id: 'a' }],
      maxRetries: 2,
      retryBaseDelayMs: 20,
      retryMaxDelayMs: 100,
      execute: async () => {
        calls++;
        attemptTimes.push(Date.now());
        if (calls < 3) { const error = new Error('temporary'); error.retryable = true; throw error; }
        return { ok: true };
      },
    });
    expect(calls).toBe(3);
    expect(result.counts.success).toBe(1);
    expect(attemptTimes[1] - attemptTimes[0]).toBeGreaterThanOrEqual(15);
    expect(attemptTimes[2] - attemptTimes[1]).toBeGreaterThanOrEqual(30);
  });

  it('records resumable checkpoint snapshots after every state change', async () => {
    const checkpoints = [];
    await runTaskGraph({
      tasks: [{ id: 'a' }],
      execute: async () => ({ ok: true }),
      onCheckpoint: async (snapshot) => checkpoints.push(snapshot),
    });
    expect(checkpoints.length).toBeGreaterThan(1);
    expect(checkpoints.at(-1).tasks[0].status).toBe('success');
  });
});

it('enforces per-specialist concurrency while allowing other specialists to run', async () => {
  let activeWorker = 0;
  let peakWorker = 0;
  let activeOther = 0;
  let peakOther = 0;
  const result = await runTaskGraph({
    tasks: [
      { id: 'a', agentId: 'worker' },
      { id: 'b', agentId: 'worker' },
      { id: 'c', agentId: 'other' },
    ],
    concurrency: 3,
    agentConcurrency: { worker: 1, other: 1 },
    execute: async (task) => {
      const isWorker = task.agentId === 'worker';
      if (isWorker) { activeWorker++; peakWorker = Math.max(peakWorker, activeWorker); }
      else { activeOther++; peakOther = Math.max(peakOther, activeOther); }
      await new Promise((resolve) => setTimeout(resolve, 15));
      if (isWorker) activeWorker--; else activeOther--;
      return { ok: true };
    },
  });
  expect(result.ok).toBe(true);
  expect(peakWorker).toBe(1);
  expect(peakOther).toBe(1);
});

it('propagates cancellation to tasks that have not started', async () => {
  const controller = new AbortController();
  const result = await runTaskGraph({
    tasks: [{ id: 'a' }, { id: 'b', dependsOn: ['a'] }],
    signal: controller.signal,
    execute: async (task) => {
      if (task.id === 'a') controller.abort();
      return { ok: true };
    },
  });
  expect(result.tasks.find((task) => task.id === 'a').status).toBe('success');
  expect(result.tasks.find((task) => task.id === 'b').status).toBe('cancelled');
});


it('pauses a specialist task at the approval boundary', async () => {
  const result = await runTaskGraph({
    tasks: [{ id: 'send', agentId: 'sender' }],
    execute: async () => {
      const error = new Error('Human approval required');
      error.code = 'AGENT_APPROVAL_REQUIRED';
      throw error;
    },
  });
  expect(result.ok).toBe(false);
  expect(result.counts.awaiting_approval).toBe(1);
  expect(result.tasks[0].status).toBe('awaiting_approval');
});

it('resumes from a durable checkpoint without rerunning successful tasks', async () => {
  const calls = [];
  const result = await runTaskGraph({
    tasks: [{ id: 'done' }, { id: 'resume', dependsOn: ['done'] }],
    resumeFrom: { tasks: [{ id: 'done', status: 'success', result: { value: 7 }, attempts: 1 }] },
    execute: async (task, { dependencies }) => {
      calls.push(task.id);
      if (task.id === 'resume') expect(dependencies.done.value).toBe(7);
      return { ok: true };
    },
  });
  expect(calls).toEqual(['resume']);
  expect(result.counts.success).toBe(2);
});

it('does not invoke an approval-gated task until the checkpoint is resumed with approval', async () => {
  const checkpoints = [];
  const task = { id: 'publish', agentId: 'publisher' };
  const paused = await runTaskGraph({
    tasks: [task],
    execute: async () => {
      const error = new Error('Explicit approval required');
      error.code = 'AGENT_APPROVAL_REQUIRED';
      throw error;
    },
    onCheckpoint: async (snapshot) => checkpoints.push(snapshot),
  });
  expect(paused.counts.awaiting_approval).toBe(1);
  let calls = 0;
  const resumed = await runTaskGraph({
    tasks: [task],
    resumeFrom: checkpoints.at(-1),
    approvedTaskIds: ['publish'],
    execute: async () => { calls++; return { ok: true, published: true }; },
  });
  expect(calls).toBe(1);
  expect(resumed.counts.success).toBe(1);
});
