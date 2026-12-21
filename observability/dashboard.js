// observability/dashboard.js
// Live Fleet Dashboard — status of 90+ agents, continuous ticks, signals, health, cost.

import { getFleetStatus, listAgents } from '../agents/fleet.js';
import { getFleetIntelligence } from '../agents/health.js';
import { getRecentSignals, getSecondBrainSnapshot } from '../agents/memory.js';
import { getDailyCost, getRecentCostEvents, getAgentCost } from './cost.js';
import { listRecentTraces } from './tracing.js';
import { listRecentEvaluations } from './evaluation.js';
import { getFailureStats } from '../agents/learning/failure-playbooks.js';
import { listSuccessfulTrajectories } from '../agents/learning/trajectory.js';

/**
 * Full live dashboard snapshot (pollable by UI).
 */
export function getLiveDashboard() {
  const fleet = getFleetStatus();
  const intelligence = getFleetIntelligence();
  const signals = getRecentSignals({ limit: 15 });
  const dailyCost = getDailyCost();
  const recentCosts = getRecentCostEvents({ limit: 15 });
  const traces = listRecentTraces({ limit: 10 });
  const evaluations = listRecentEvaluations({ limit: 10 });
  const failures = getFailureStats();
  const successTraj = listSuccessfulTrajectories({ limit: 10 });

  // Top agents by cost
  const agents = listAgents();
  const agentCosts = agents
    .map((a) => ({ ...getAgentCost(a.id), name: a.name, status: a.status, continuous: a.continuous }))
    .filter((a) => a.totalUsd > 0)
    .sort((a, b) => b.totalUsd - a.totalUsd)
    .slice(0, 15);

  const continuous = agents.filter((a) => a.continuous).map((a) => ({
    id: a.id,
    name: a.name,
    status: a.status,
    schedule: a.schedule || null,
    lastRunAt: a.lastRunAt,
    priority: a.priority,
  }));

  return {
    at: new Date().toISOString(),
    fleet: {
      totalAgents: fleet.totalAgents,
      continuousAgents: fleet.continuousAgents,
      activeAgents: fleet.activeAgents,
      currentlyRunning: fleet.currentlyRunning,
      continuousHealthy: fleet.continuousHealthy,
    },
    continuous,
    health: intelligence.health,
    evaluation: intelligence.evaluation,
    secondBrain: getSecondBrainSnapshot(),
    signals,
    cost: {
      today: dailyCost,
      recentEvents: recentCosts,
      topAgentsByCost: agentCosts,
    },
    traces: traces.map((t) => ({
      traceId: t.traceId,
      name: t.name,
      status: t.status,
      totalCostUsd: t.totalCostUsd,
      totalTokens: t.totalTokens,
      spanCount: t.spans?.length || 0,
      startedAt: t.startedAt,
      endedAt: t.endedAt,
    })),
    evaluations: evaluations.map((e) => ({
      evaluationId: e.evaluationId,
      journeyId: e.journeyId,
      grade: e.grade,
      overall: e.overall,
      scores: e.scores,
      judgedAt: e.judgedAt,
    })),
    failures: {
      counts: failures.counts,
      recentCount: failures.recent?.length || 0,
    },
    learning: {
      recentSuccessfulTrajectories: successTraj.length,
    },
  };
}
