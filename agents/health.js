// agents/health.js
// Fleet Health Agent + Evaluation Agent — keep the 80–90+ agent system reliable.

import { listAgents, getFleetStatus, markAgentError, markAgentIdle, AGENT_STATUS } from './fleet.js';
import { recordSignal, getSecondBrainSnapshot, globalMemory } from './memory.js';
import { runs, errors as dbErrors, tasks } from '../database/index.js';

/**
 * Fleet Health Agent — runs periodically, reports stuck agents, high error rates, scheduler gaps.
 */
export function runFleetHealthCheck({ schedulerRunning = null } = {}) {
  const status = getFleetStatus();
  const agents = listAgents();
  const recentRuns = runs.listRecent({ limit: 50 });
  const recentErrors = dbErrors.listRecent({ limit: 30 });

  const issues = [];

  if (schedulerRunning === false && status.scheduledAgents > 0) {
    issues.push({
      severity: 'high',
      code: 'scheduler_stopped',
      message: "Scheduler is not running; " + status.scheduledAgents + " scheduled agents cannot execute.",
    });
  }
  if (status.continuousNeverRun > 0) {
    issues.push({
      severity: 'medium',
      code: 'scheduled_agents_never_run',
      message: status.continuousNeverRun + " scheduled agents have no verified execution history.",
    });
  }

  // Agents stuck in RUNNING for too long (heuristic: no lastRunAt update logic yet → check consecutive failures)
  for (const a of agents) {
    if (a.consecutiveFailures >= 3) {
      issues.push({
        severity: 'high',
        agentId: a.id,
        message: `Agent ${a.name} has ${a.consecutiveFailures} consecutive failures`,
      });
    }
    if (a.status === AGENT_STATUS.ERROR) {
      issues.push({
        severity: 'medium',
        agentId: a.id,
        message: `Agent ${a.name} is in ERROR state`,
      });
    }
  }

  const failedRuns = recentRuns.filter((r) => r.status === 'failed').length;
  if (failedRuns > 10) {
    issues.push({
      severity: 'high',
      message: `${failedRuns} failed runs in last 50`,
    });
  }

  const report = {
    at: new Date().toISOString(),
    fleet: {
      totalAgents: status.totalAgents,
      continuous: status.continuousAgents,
      scheduledAgents: status.scheduledAgents,
      operationalAgents: status.operationalAgents,
      neverRunAgents: status.neverRunAgents,
      continuousHealthy: status.continuousHealthy,
      continuousNeverRun: status.continuousNeverRun,
      currentlyRunning: status.currentlyRunning,
      schedulerRunning,
    },
    recentRuns: recentRuns.length,
    failedRuns,
    recentErrors: recentErrors.length,
    issues,
    healthy: issues.filter((i) => i.severity === 'high').length === 0,
  };

  recordSignal({
    agentId: 'sys-health',
    type: 'health',
    summary: report.healthy
      ? `Fleet healthy: ${status.totalAgents} agents, ${status.continuousAgents} continuous`
      : `Fleet issues: ${issues.length} problems detected`,
    data: report,
    severity: report.healthy ? 'info' : 'warn',
  });

  globalMemory.set('last-health-report', report);
  markAgentIdle('sys-health', report);

  return report;
}

/**
 * Evaluation Agent — scores recent successful runs / journey outcomes (lightweight).
 */
export function runFleetEvaluation({ limit = 20 } = {}) {
  const recent = runs.listRecent({ limit });
  const success = recent.filter((r) => r.status === 'success');
  const failed = recent.filter((r) => r.status === 'failed');
  const successRate = recent.length ? success.length / recent.length : 1;

  const score = Math.round(successRate * 100);
  const evaluation = {
    at: new Date().toISOString(),
    sampleSize: recent.length,
    successCount: success.length,
    failedCount: failed.length,
    successRate: Number(successRate.toFixed(3)),
    score,
    grade: score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : 'D',
  };

  recordSignal({
    agentId: 'sys-eval',
    type: 'evaluation',
    summary: `Fleet evaluation score ${score}/100 (grade ${evaluation.grade}) over ${recent.length} runs`,
    data: evaluation,
    severity: score >= 75 ? 'info' : 'warn',
  });

  globalMemory.set('last-evaluation', evaluation);
  markAgentIdle('sys-eval', evaluation);

  return evaluation;
}

/**
 * Combined status for orchestrator / dashboard / Control.
 */
export function getFleetIntelligence() {
  return {
    health: globalMemory.get('last-health-report') || null,
    evaluation: globalMemory.get('last-evaluation') || null,
    secondBrain: getSecondBrainSnapshot(),
    fleet: getFleetStatus(),
  };
}
