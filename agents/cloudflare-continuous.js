// agents/cloudflare-continuous.js
// Cloudflare-oriented continuous agent runners.
// Design target: Durable Objects + Queues + Cron Triggers for low-latency passive agents.
// This module provides the contract + local fallback so the fleet can run today
// while Cloudflare Workers deployment is phased in.

import { listAgents, markAgentRunning, markAgentIdle, markAgentError, emit, FLEET_EVENTS } from './fleet.js';
import { recordSignal } from './memory.js';
import { runFleetHealthCheck, runFleetEvaluation } from './health.js';

/**
 * Local runner for a continuous agent tick.
 * In production Cloudflare, the same logic runs inside a Durable Object or Queue consumer.
 */
export async function runContinuousAgentTick(agentId, context = {}) {
  const agents = listAgents();
  const agent = agents.find((a) => a.id === agentId);
  if (!agent) {
    return { ok: false, error: `unknown agent ${agentId}` };
  }

  markAgentRunning(agentId);
  emit(FLEET_EVENTS.AGENT_STARTED, { agentId });

  try {
    let result;

    // Built-in system agents
    if (agentId === 'sys-health') {
      result = runFleetHealthCheck();
    } else if (agentId === 'sys-eval') {
      result = runFleetEvaluation();
    } else if (agentId === 'sys-memory') {
      // Memory agent: just touch second-brain snapshot and clean old signals if needed
      const { getSecondBrainSnapshot } = await import('./memory.js');
      result = { ok: true, snapshot: getSecondBrainSnapshot() };
    } else if (agentId.startsWith('monitor-') || agentId.startsWith('mon-')) {
      // Generic monitor: record a heartbeat signal; real scraping/search is delegated to research tools later
      result = {
        ok: true,
        agentId,
        note: 'Monitor tick completed (heartbeat). Wire web_search / browser for live data.',
        at: new Date().toISOString(),
      };
      recordSignal({
        agentId,
        type: agentId.includes('client') ? 'client' : agentId.includes('opp') ? 'opportunity' : 'news',
        summary: `Monitor tick: ${agent.name}`,
        data: { heartbeat: true },
        severity: 'info',
      });
    } else {
      result = {
        ok: true,
        agentId,
        note: 'Continuous tick — no specialized handler yet',
        at: new Date().toISOString(),
      };
    }

    markAgentIdle(agentId, result);
    emit(FLEET_EVENTS.AGENT_FINISHED, { agentId, result });
    return { ok: true, agentId, result };
  } catch (err) {
    markAgentError(agentId, err.message);
    emit(FLEET_EVENTS.AGENT_FAILED, { agentId, error: err.message });
    recordSignal({
      agentId,
      type: 'health',
      summary: `Continuous agent failed: ${err.message}`,
      data: { error: err.message },
      severity: 'error',
    });
    return { ok: false, agentId, error: err.message };
  }
}

/**
 * Cloudflare Workers deployment contract (documentation + config shape).
 * Deploy separately with wrangler; this object is the source of truth for env + bindings.
 */
export const CLOUDFLARE_CONTINUOUS_SPEC = {
  name: 'ai-browser-agent-continuous',
  durableObjects: [
    { name: 'FLEET_COORDINATOR', className: 'FleetCoordinator' },
    { name: 'MONITOR_AGENT', className: 'MonitorAgentDO' },
  ],
  queues: [
    { name: 'fleet-ticks', consumer: 'continuous-tick-consumer' },
    { name: 'fleet-signals', consumer: 'signal-router' },
  ],
  cronTriggers: [
    { cron: '*/15 * * * *', description: 'sys-health + high-priority monitors' },
    { cron: '0 * * * *', description: 'sys-eval + broader monitors' },
  ],
  bindings: {
    AI: 'Workers AI',
    BROWSER: 'Browser Rendering',
    DB: 'D1 or external Postgres',
  },
  notes: [
    'Local mode uses runContinuousAgentTick via scheduler tasks.',
    'Cloudflare mode: Queue messages { agentId, triggeredAt } → consumer calls same tick logic.',
    'Durable Object FleetCoordinator holds live status + last tick times for sub-minute coordination.',
  ],
};

export function getCloudflareDeploymentNotes() {
  return CLOUDFLARE_CONTINUOUS_SPEC;
}
