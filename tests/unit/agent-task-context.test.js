import { describe, expect, it, vi } from 'vitest';
import { resolveAgentTaskContext } from '../../agent/task-context.js';

describe('durable agent task context', () => {
  function stores({ existingTask = null, existingRun = null } = {}) {
    const tasksStore = {
      get: vi.fn((id) => existingTask?.id === id ? existingTask : null),
      create: vi.fn(({ name, goal, metadata }) => ({ id: 'task-created', name, goal, metadata })),
    };
    const runsStore = { get: vi.fn((id) => existingRun?.id === id ? existingRun : null) };
    return { tasksStore, runsStore };
  }

  it('creates a tenant-scoped durable task for a goal-only run', () => {
    const { tasksStore, runsStore } = stores();
    const result = resolveAgentTaskContext({ goal: 'Research a company and prepare a verified brief', tasksStore, runsStore });
    expect(tasksStore.create).toHaveBeenCalledWith({ name: 'Ad hoc agent run', goal: 'Research a company and prepare a verified brief', metadata: { source: 'ad_hoc', resumable: true } });
    expect(result.task.id).toBe('task-created');
    expect(result.goal).toBe('Research a company and prepare a verified brief');
  });

  it('reuses the task goal when only a valid task ID is supplied', () => {
    const existingTask = { id: 'task-1', goal: 'Audit the preview environment' };
    const { tasksStore, runsStore } = stores({ existingTask });
    const result = resolveAgentTaskContext({ taskId: 'task-1', tasksStore, runsStore });
    expect(result.task).toBe(existingTask);
    expect(result.goal).toBe(existingTask.goal);
    expect(tasksStore.create).not.toHaveBeenCalled();
  });

  it('rehydrates the original durable task from a run ID', () => {
    const existingTask = { id: 'task-1', goal: 'Continue a saved task' };
    const existingRun = { id: 'run-1', task_id: 'task-1' };
    const { tasksStore, runsStore } = stores({ existingTask, existingRun });
    const result = resolveAgentTaskContext({ runId: 'run-1', tasksStore, runsStore });
    expect(result.task).toBe(existingTask);
    expect(result.existingRun).toBe(existingRun);
  });

  it('rejects mismatched task/run identities and non-durable legacy ad-hoc runs', () => {
    const existingTask = { id: 'task-1', goal: 'Continue a saved task' };
    const existingRun = { id: 'run-1', task_id: 'task-2' };
    const mismatched = stores({ existingTask, existingRun });
    expect(() => resolveAgentTaskContext({ taskId: 'task-1', runId: 'run-1', tasksStore: mismatched.tasksStore, runsStore: mismatched.runsStore })).toThrow(/does not belong/);
    const legacy = stores({ existingRun: { id: 'run-legacy', task_id: 'ad-hoc' } });
    expect(() => resolveAgentTaskContext({ runId: 'run-legacy', tasksStore: legacy.tasksStore, runsStore: legacy.runsStore })).toThrow(/no durable task context/);
  });

  it('rejects a new goal that does not match an existing durable task', () => {
    const existingTask = { id: 'task-1', goal: 'Continue the saved research task' };
    const existingRun = { id: 'run-1', task_id: 'task-1' };
    const { tasksStore, runsStore } = stores({ existingTask, existingRun });
    expect(() => resolveAgentTaskContext({
      runId: 'run-1',
      goal: 'Start a different task',
      tasksStore,
      runsStore,
    })).toThrow(/does not match the durable task goal/);
  });

  it('rejects empty goals and unknown task IDs', () => {
    const { tasksStore, runsStore } = stores();
    expect(() => resolveAgentTaskContext({ goal: '   ', tasksStore, runsStore })).toThrow(/non-empty goal/);
    expect(() => resolveAgentTaskContext({ taskId: 'missing', goal: 'Continue', tasksStore, runsStore })).toThrow(/task not found/);
  });
});
