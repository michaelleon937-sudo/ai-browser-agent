// agents/boot-continuous.js
// Registers every continuous/passive agent that has a cron schedule as a real
// scheduled task so the existing scheduler keeps them alive (Leo-style passive fleet).

import { tasks, kv } from '../database/index.js';
import { computeNextRun } from '../scheduler/index.js';
import { getContinuousAgentsForScheduler, setAgentStatus, AGENT_STATUS } from './fleet.js';
import { config } from '../config/index.js';

const FLEET_TASK_PREFIX = 'fleet:';
const TASK_MAP_KEY = 'fleet:task-map';

function getFleetTaskMap() {
  try {
    return kv.get(TASK_MAP_KEY) || {};
  } catch {
    return {};
  }
}

function setFleetTaskMap(map) {
  try {
    kv.set(TASK_MAP_KEY, map);
  } catch {}
}

/**
 * Ensure every continuous agent with a schedule exists as a task.
 * Idempotent — safe to call on every boot.
 */
export function bootContinuousAgents({ timezone } = {}) {
  const tz = timezone || config.scheduler?.defaultTimezone || 'Africa/Dar_es_Salaam';
  const continuous = getContinuousAgentsForScheduler();
  const results = [];
  const map = getFleetTaskMap();

  for (const agent of continuous) {
    if (!agent.schedule) continue;

    const goal = `Continuous agent: ${agent.name}. ${agent.description || ''}. ` +
      `Agent ID: ${agent.id}. Capabilities: ${(agent.capabilities || []).join(', ')}. ` +
      `Run monitoring / passive work for this agent and emit fleet events when signals are found.`;

    const metadata = {
      fleetAgentId: agent.id,
      fleetAgentType: agent.type,
      continuous: true,
      priority: agent.priority || 5,
      source: 'agents/boot-continuous',
    };

    let taskId = map[agent.id];
    let task = taskId ? tasks.get(taskId) : null;

    // Also try to find by metadata scan if map missing
    if (!task) {
      const all = tasks.list({ limit: 500 });
      task = all.find((t) => {
        try {
          const m = typeof t.metadata_json === 'string' ? JSON.parse(t.metadata_json || '{}') : (t.metadata_json || {});
          return m.fleetAgentId === agent.id;
        } catch {
          return false;
        }
      }) || null;
      if (task) {
        map[agent.id] = task.id;
        taskId = task.id;
      }
    }

    try {
      const next = computeNextRun(agent.schedule, tz);
      if (!task) {
        task = tasks.create({
          name: `[Fleet] ${agent.name}`,
          goal,
          cronExpression: agent.schedule,
          timezone: tz,
          metadata,
        });
        map[agent.id] = task.id;
        if (next) tasks.setNextRun(task.id, next);
        results.push({ agentId: agent.id, taskId: task.id, action: 'created', nextRunAt: next });
      } else {
        tasks.update(task.id, {
          name: `[Fleet] ${agent.name}`,
          goal,
          cronExpression: agent.schedule,
          timezone: tz,
          nextRunAt: next,
          metadata,
        });
        map[agent.id] = task.id;
        results.push({ agentId: agent.id, taskId: task.id, action: 'refreshed', nextRunAt: next });
      }
      setAgentStatus(agent.id, AGENT_STATUS.IDLE);
    } catch (err) {
      results.push({ agentId: agent.id, action: 'error', error: err.message });
    }
  }

  setFleetTaskMap(map);

  return {
    ok: true,
    registered: results.filter((r) => r.action !== 'error').length,
    results,
    totalContinuous: continuous.length,
  };
}

export function getTaskIdForFleetAgent(agentId) {
  const map = getFleetTaskMap();
  return map[agentId] || null;
}

export function listBootedFleetTasks() {
  const map = getFleetTaskMap();
  return Object.entries(map).map(([agentId, taskId]) => ({ agentId, taskId }));
}
