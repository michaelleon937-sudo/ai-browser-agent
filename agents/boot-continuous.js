// agents/boot-continuous.js
// Registers every continuous/passive agent that has a cron schedule as a real
// scheduled task so the existing scheduler keeps them alive (Leo-style passive fleet).

import { tasks } from '../database/index.js';
import { computeNextRun } from '../scheduler/index.js';
import { getContinuousAgentsForScheduler, listAgents, setAgentStatus, AGENT_STATUS } from './fleet.js';
import { config } from '../config/index.js';

const FLEET_TASK_PREFIX = 'fleet:';

/**
 * Ensure every continuous agent with a schedule exists as a task.
 * Idempotent — safe to call on every boot.
 */
export function bootContinuousAgents({ timezone } = {}) {
  const tz = timezone || config.scheduler?.defaultTimezone || 'Africa/Dar_es_Salaam';
  const continuous = getContinuousAgentsForScheduler();
  const results = [];

  for (const agent of continuous) {
    if (!agent.schedule) continue;

    const taskId = `${FLEET_TASK_PREFIX}${agent.id}`;
    let task = tasks.get(taskId);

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

    if (!task) {
      // Create with a stable id by direct insert pattern used elsewhere
      const now = new Date().toISOString();
      const next = computeNextRun(agent.schedule, tz);
      try {
        // tasks.create always generates nanoid; we need stable id → use raw insert via update path after create + rename is messy.
        // Instead create then immediately ensure metadata, and keep a mapping.
        task = tasks.create({
          name: `[Fleet] ${agent.name}`,
          goal,
          cronExpression: agent.schedule,
          timezone: tz,
          metadata: { ...metadata, desiredStableId: taskId },
        });
        // Store mapping so we can find it next boot
        const map = getFleetTaskMap();
        map[agent.id] = task.id;
        setFleetTaskMap(map);
        if (next) tasks.setNextRun(task.id, next);
        results.push({ agentId: agent.id, taskId: task.id, action: 'created', nextRunAt: next });
      } catch (err) {
        results.push({ agentId: agent.id, action: 'error', error: err.message });
      }
    } else {
      // Refresh schedule / goal if changed
      const next = computeNextRun(agent.schedule, tz);
      tasks.update(task.id, {
        name: `[Fleet] ${agent.name}`,
        goal,
        cronExpression: agent.schedule,
        timezone: tz,
        nextRunAt: next,
        metadata,
      });
      results.push({ agentId: agent.id, taskId: task.id, action: 'refreshed', nextRunAt: next });
    }

    setAgentStatus(agent.id, AGENT_STATUS.IDLE);
  }

  return {
    ok: true,
    registered: results.length,
    results,
    totalContinuous: continuous.length,
  };
}

function getFleetTaskMap() {
  try {
    const { kv } = require('../database/index.js');
    return kv.get('fleet:task-map') || {};
  } catch {
    return {};
  }
}

function setFleetTaskMap(map) {
  try {
    const { kv } = require('../database/index.js');
    kv.set('fleet:task-map', map);
  } catch {}
}

/**
 * Resolve the task id that belongs to a fleet continuous agent.
 */
export function getTaskIdForFleetAgent(agentId) {
  const map = getFleetTaskMap();
  return map[agentId] || null;
}

export function listBootedFleetTasks() {
  const map = getFleetTaskMap();
  return Object.entries(map).map(([agentId, taskId]) => ({ agentId, taskId }));
}
