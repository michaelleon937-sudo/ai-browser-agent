// agents/boot-continuous.js
// Idempotently registers scheduled fleet agents in the durable task store.

import { tasks, LEGACY_TENANT } from '../database/index.js';
import { currentTenantId, withTenant } from '../browser/tenant-context.js';
import { computeNextRun } from '../scheduler/index.js';
import { getContinuousAgentsForScheduler, setAgentStatus, AGENT_STATUS } from './fleet.js';
import { config } from '../config/index.js';

function readMetadata(task) {
  if (task?.metadata && typeof task.metadata === 'object') return task.metadata;
  if (typeof task?.metadata_json === 'string') {
    try { return JSON.parse(task.metadata_json) || {}; } catch { return {}; }
  }
  return {};
}

function getFleetTasks() {
  return tasks.list({ limit: 1000 }).filter((task) => Boolean(readMetadata(task).fleetAgentId));
}

export function bootContinuousAgents(options = {}) {
  const currentTenant = currentTenantId();
  if (!options.tenantId && !currentTenant && typeof tasks.listTenantIds === 'function') {
    const tenantIds = tasks.listTenantIds();
    if (!tenantIds.length) tenantIds.push(LEGACY_TENANT);
    if (!tenantIds.length) tenantIds.push(LEGACY_TENANT);
    const results = tenantIds.map((tenantId) => tenantId === LEGACY_TENANT
      ? bootContinuousAgents({ ...options, tenantId })
      : withTenant(tenantId, () => bootContinuousAgents({ ...options, tenantId })));
    return {
      ok: results.every((item) => item.ok),
      registered: results.reduce((sum, item) => sum + (item.registered || 0), 0),
      duplicatesDisabled: results.reduce((sum, item) => sum + (item.duplicatesDisabled || 0), 0),
      totalContinuous: results.reduce((sum, item) => sum + (item.totalContinuous || 0), 0),
      results: results.flatMap((item, index) => (item.results || []).map((entry) => ({ ...entry, tenantId: tenantIds[index] }))),
      tenants: results,
    };
  }
  const timezone = options.timezone;
  const tz = timezone || config.scheduler?.defaultTimezone || 'Africa/Dar_es_Salaam';
  const continuous = getContinuousAgentsForScheduler();
  const existing = getFleetTasks().sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));
  const byAgent = new Map();
  let duplicatesDisabled = 0;

  for (const task of existing) {
    const metadata = readMetadata(task);
    const agentId = metadata.fleetAgentId;
    if (!agentId) continue;
    if (!byAgent.has(agentId)) {
      byAgent.set(agentId, task);
      continue;
    }
    if (task.status !== 'running' && !metadata.fleetDisabledDuplicateOf) {
      const keeper = byAgent.get(agentId);
      tasks.update(task.id, {
        cronExpression: null,
        nextRunAt: null,
        metadata: { ...metadata, fleetDisabledDuplicateOf: keeper.id },
      });
      duplicatesDisabled += 1;
    }
  }

  const results = [];
  for (const agent of continuous) {
    if (!agent.schedule) continue;
    const goal = `Continuous agent: ${agent.name}. ${agent.description || ''}. Agent ID: ${agent.id}. Capabilities: ${(agent.capabilities || []).join(', ')}. Research and monitor using the available browser/search tools, persist evidence-backed signals, and never perform external side effects without approval.`;
    const metadata = {
      fleetAgentId: agent.id,
      fleetAgentType: agent.type,
      continuous: true,
      priority: agent.priority || 5,
      source: 'agents/boot-continuous',
    };
    const next = computeNextRun(agent.schedule, tz);
    const existingTask = byAgent.get(agent.id);

    try {
      let task;
      if (!existingTask) {
        task = tasks.create({
          name: `[Fleet] ${agent.name}`,
          goal,
          cronExpression: agent.schedule,
          timezone: tz,
          metadata,
        });
        if (next) tasks.setNextRun(task.id, next);
        byAgent.set(agent.id, task);
        results.push({ agentId: agent.id, taskId: task.id, action: 'created', nextRunAt: next });
      } else {
        task = tasks.update(existingTask.id, {
          name: `[Fleet] ${agent.name}`,
          goal,
          cronExpression: agent.schedule,
          timezone: tz,
          nextRunAt: next,
          metadata,
        });
        results.push({ agentId: agent.id, taskId: existingTask.id, action: 'refreshed', nextRunAt: next });
      }
      setAgentStatus(agent.id, AGENT_STATUS.IDLE);
    } catch (err) {
      results.push({ agentId: agent.id, action: 'error', error: err?.message || String(err) });
    }
  }

  return {
    ok: results.every((item) => item.action !== 'error'),
    registered: results.filter((item) => item.action !== 'error').length,
    duplicatesDisabled,
    results,
    totalContinuous: continuous.length,
  };
}

export function getTaskIdForFleetAgent(agentId) {
  const task = getFleetTasks().find((item) => readMetadata(item).fleetAgentId === agentId && !readMetadata(item).fleetDisabledDuplicateOf);
  return task?.id || null;
}

export function listBootedFleetTasks() {
  const seen = new Set();
  return getFleetTasks().flatMap((task) => {
    const metadata = readMetadata(task);
    const agentId = metadata.fleetAgentId;
    if (!agentId || metadata.fleetDisabledDuplicateOf || seen.has(agentId)) return [];
    seen.add(agentId);
    return [{ agentId, taskId: task.id, schedule: task.cron_expression || null, status: task.status }];
  });
}
