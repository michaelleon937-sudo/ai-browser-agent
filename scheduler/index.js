// scheduler/index.js
// Lightweight in-process scheduler. Polls the `tasks` table every
// SCHEDULER_TICK_MS for due scheduled tasks and enqueues a run.
// Fleet continuous agents (metadata.fleetAgentId) run via continuous tick,
// not the full browser agent loop.

import cronParser from 'cron-parser';
import { tasks, runs } from '../database/index.js';
import { runAgent } from '../agent/index.js';
import { config } from '../config/index.js';
import { notify } from '../notifications/index.js';

let timer = null;
let ticking = false;

export function startScheduler() {
  if (timer) return;
  console.log(`[scheduler] starting, tick=${config.scheduler.tickMs}ms`);
  timer = setInterval(tick, config.scheduler.tickMs);
  tick().catch((err) => console.error('[scheduler] initial tick failed:', err));
}

export function stopScheduler() {
  if (timer) clearInterval(timer);
  timer = null;
}

export function isSchedulerRunning() {
  return Boolean(timer);
}

async function tick() {
  if (ticking) return;
  ticking = true;
  try {
    const due = tasks.dueForRun(new Date().toISOString());
    for (const task of due) {
      try {
        await runDueTask(task);
      } catch (err) {
        console.error(`[scheduler] task ${task.id} failed to run:`, err);
        notify({ level: 'error', subject: `Scheduler error: ${task.name}`, body: err.message });
      }
    }
  } finally {
    ticking = false;
  }
}

function parseTaskMetadata(task) {
  try {
    if (!task.metadata_json) return {};
    return typeof task.metadata_json === 'string'
      ? JSON.parse(task.metadata_json)
      : task.metadata_json;
  } catch {
    return {};
  }
}

async function runDueTask(task) {
  const next = computeNextRun(task.cron_expression, task.timezone);
  tasks.setNextRun(task.id, next);

  if (task.status === 'running') {
    console.warn(`[scheduler] skipping ${task.name}: previous run still in progress`);
    return;
  }

  const meta = parseTaskMetadata(task);

  // Fleet continuous agent path — lightweight tick, no full browser journey
  if (meta.fleetAgentId || meta.continuous) {
    console.log(`[scheduler] fleet continuous tick: ${meta.fleetAgentId || task.name} (${task.id})`);
    tasks.setStatus(task.id, 'running', { lastRunAt: new Date().toISOString() });
    try {
      const { runContinuousAgentTick } = await import('../agents/cloudflare-continuous.js');
      const { assertAgentRunnable } = await import('../safety/kill-switch.js');
      try {
        assertAgentRunnable(meta.fleetAgentId);
      } catch (killErr) {
        console.warn(`[scheduler] skip ${meta.fleetAgentId}: ${killErr.message}`);
        tasks.setStatus(task.id, 'idle', { lastStatus: 'skipped_kill_or_circuit' });
        return;
      }
      const result = await runContinuousAgentTick(meta.fleetAgentId, { taskId: task.id, meta });
      tasks.setStatus(task.id, 'idle', {
        lastRunAt: new Date().toISOString(),
        lastStatus: result.ok ? 'success' : 'failed',
        errorMessage: result.ok ? null : result.error,
      });
    } catch (err) {
      console.error(`[scheduler] continuous tick failed for ${meta.fleetAgentId}:`, err);
      tasks.setStatus(task.id, 'idle', {
        lastStatus: 'failed',
        errorMessage: err.message,
      });
    }
    return;
  }

  console.log(`[scheduler] running due task: ${task.name} (${task.id})`);
  runAgent({ taskId: task.id }).catch((err) => {
    console.error(`[scheduler] runAgent crashed for ${task.id}:`, err);
  });
}

export function computeNextRun(cronExpression, timezone) {
  if (!cronExpression) return null;
  try {
    const interval = cronParser.parseExpression(cronExpression, {
      currentDate: new Date(),
      tz: timezone || config.scheduler.defaultTimezone,
    });
    return interval.next().toISOString();
  } catch (err) {
    console.error(`[scheduler] invalid cron expression "${cronExpression}":`, err.message);
    return null;
  }
}

export function scheduleTask(taskId, cronExpression, timezone) {
  const next = computeNextRun(cronExpression, timezone);
  tasks.update(taskId, { cronExpression, timezone, nextRunAt: next });
  return { nextRunAt: next };
}

export function unscheduleTask(taskId) {
  tasks.update(taskId, { cronExpression: null, nextRunAt: null });
}
