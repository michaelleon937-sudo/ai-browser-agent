// scheduler/index.js
// Lightweight in-process scheduler. Polls the `tasks` table every
// SCHEDULER_TICK_MS for due scheduled tasks (cron expression stored per task)
// and enqueues a run. Designed to survive process restarts: cron state is
// recomputed from `next_run_at` stored in the DB, not from memory.


import cronParser from 'cron-parser';
import { tasks, runs, LEGACY_TENANT } from '../database/index.js';
import { withTenant } from '../browser/tenant-context.js';
import { runAgent } from '../agent/index.js';
import { config } from '../config/index.js';
import { notify } from '../notifications/index.js';


let timer = null;
let ticking = false;


export function startScheduler() {
  if (timer) return;
  console.log(`[scheduler] starting, tick=${config.scheduler.tickMs}ms`);
  timer = setInterval(tick, config.scheduler.tickMs);
  // Fire once immediately on boot so a restart doesn't wait a full tick.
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
  if (ticking) return; // avoid overlapping ticks if a run is slow to enqueue
  ticking = true;
  try {
    const nowIso = new Date().toISOString();
    // Visit each tenant partition explicitly. Legacy remains unbound so
    // single-tenant browser sessions retain their historical behaviour.
    for (const tenantId of tasks.listTenantIds()) {
      const runTenantQueue = async () => {
        for (const existing of tasks.list({ limit: 1000 })) {
          let metadata = {};
          try { metadata = typeof existing.metadata_json === 'string' ? JSON.parse(existing.metadata_json) : (existing.metadata || {}); } catch { metadata = {}; }
          if (metadata.oneShot && existing.status === 'running' && existing.last_run_at && Date.now() - Date.parse(existing.last_run_at) > 15 * 60 * 1000) {
            if (metadata.researchJobId) {
              const { recoverStaleResearchTask } = await import('../agents/research-jobs.js');
              recoverStaleResearchTask(existing.id, metadata);
            } else {
              tasks.setStatus(existing.id, 'idle', { errorMessage: 'Recovered stale one-shot task.' });
              tasks.update(existing.id, { cronExpression: '* * * * *', nextRunAt: nowIso });
            }
          }
        }
        const due = tasks.dueForRun(nowIso);
        for (const task of due) {
          try {
            await runDueTask(task);
          } catch (err) {
            console.error(`[scheduler] task ${task.id} failed to run:`, err);
            notify({ level: 'error', subject: `Scheduler error: ${task.name}`, body: err.message });
          }
        }
      };
      if (tenantId === LEGACY_TENANT) await runTenantQueue();
      else await withTenant(tenantId, runTenantQueue);
    }
  } finally {
    ticking = false;
  }
}


async function runDueTask(task) {
  let metadata = {};
  try { metadata = typeof task.metadata_json === 'string' ? JSON.parse(task.metadata_json) : (task.metadata || {}); } catch { metadata = {}; }

  if (task.status === 'running') {
    if (metadata.oneShot) tasks.setNextRun(task.id, new Date(Date.now() + 60000).toISOString());
    else tasks.setNextRun(task.id, computeNextRun(task.cron_expression, task.timezone));
    console.warn(`[scheduler] skipping ${task.name}: previous run still in progress`);
    return;
  }

  // One-shot tasks are removed from the due queue before execution; the research runner
  // explicitly re-queues only failed/recoverable tasks and advances the next agent on success.
  if (metadata.oneShot) tasks.setNextRun(task.id, null);
  else tasks.setNextRun(task.id, computeNextRun(task.cron_expression, task.timezone));

  console.log(`[scheduler] running due task: ${task.name} (${task.id})`);
  if (metadata.researchJobId) {
    const { runResearchAgentTask } = await import('../agents/research-jobs.js');
    runResearchAgentTask(task.id, metadata).catch((err) => console.error(`[scheduler] research task ${task.id} failed:`, err));
    return;
  }
  if (metadata.fleetAgentId) {
    const { runContinuousAgentTick } = await import('../agents/cloudflare-continuous.js');
    runContinuousAgentTick(metadata.fleetAgentId, { scheduledTaskId: task.id }).then((result) => {
      if (!result?.ok) notify({ level: 'error', subject: `Fleet task failed: ${task.name}`, body: result?.error || 'Continuous agent returned a failed result.' });
    }).catch((err) => {
      console.error(`[scheduler] fleet tick crashed for ${task.id}:`, err);
      notify({ level: 'error', subject: `Fleet scheduler error: ${task.name}`, body: err?.message || String(err) });
    });
    return;
  }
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
