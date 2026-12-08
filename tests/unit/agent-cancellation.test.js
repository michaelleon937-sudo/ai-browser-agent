import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { providerMock } = vi.hoisted(() => ({ providerMock: { nextAction: vi.fn() } }));
vi.mock('../../agent/ai/index.js', async () => {
  const actual = await vi.importActual('../../agent/ai/index.js');
  return { ...actual, getProvider: () => providerMock };
});

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-cancellation-'));
process.env.DATA_DIR = tmpRoot;
process.env.NODE_ENV = 'test';

const { runAgent, cancelRun } = await import('../../agent/index.js');
const { tasks, runs, closeAllConnections } = await import('../../database/index.js');

beforeEach(() => {
  providerMock.nextAction.mockReset();
});

afterAll(async () => {
  await closeAllConnections();
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

async function createActiveRun() {
  const task = tasks.create({ name: 'Cancellation test', goal: 'Stop the active run safely' });
  const run = runs.start({ taskId: task.id });
  return { task, run, execution: runAgent({ taskId: task.id, runId: run.id }) };
}

describe('cooperative agent run cancellation', () => {
  it('observes a durable cancellation request from a separate Control process', async () => {
    providerMock.nextAction.mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve({ done: true }), 1_200)));
    const { task, run, execution } = await createActiveRun();

    await vi.waitFor(() => expect(providerMock.nextAction).toHaveBeenCalled(), { timeout: 2_000 });
    expect(runs.requestCancel(run.id).status).toBe('cancelling');

    const result = await execution;
    expect(result.status).toBe('cancelled');
    expect(runs.get(run.id).status).toBe('cancelled');
    expect(tasks.get(task.id).status).toBe('cancelled');
  });

  it('aborts the local active run immediately and persists its cancelled state', async () => {
    providerMock.nextAction.mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve({ done: true }), 500)));
    const { task, run, execution } = await createActiveRun();

    await vi.waitFor(() => expect(providerMock.nextAction).toHaveBeenCalled(), { timeout: 2_000 });
    expect(cancelRun(run.id)).toMatchObject({ cancelled: true, runId: run.id });

    const result = await execution;
    expect(result.status).toBe('cancelled');
    expect(runs.get(run.id).status).toBe('cancelled');
    expect(tasks.get(task.id).status).toBe('cancelled');
    expect(cancelRun(run.id)).toMatchObject({ cancelled: false, reason: 'run_not_active' });
  });
});
