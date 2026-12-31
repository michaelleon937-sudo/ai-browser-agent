export const DEFAULT_STALE_RUNNING_MS = 15 * 60 * 1000;

export function classifyFleetAgent(agent = {}, now = Date.now(), staleRunningAfterMs = DEFAULT_STALE_RUNNING_MS) {
  const runsTotal = Number(agent.runsTotal) || 0;
  const lastRunMs = Date.parse(agent.lastRunAt || '');
  const hasRun = runsTotal > 0 && Number.isFinite(lastRunMs);
  const status = String(agent.status || 'idle').toLowerCase();
  const consecutiveFailures = Number(agent.consecutiveFailures) || 0;
  const updatedAtMs = Date.parse(agent.updatedAt || '');
  const failed = status === 'error' || consecutiveFailures > 0;
  const staleRunning = status === 'running' &&
    (!Number.isFinite(updatedAtMs) || now - updatedAtMs > staleRunningAfterMs);
  const operational = hasRun && !failed && !staleRunning &&
    (status === 'idle' || status === 'running');
  const executionState = !hasRun ? 'configured'
    : failed ? 'failed'
    : staleRunning ? 'stale'
    : operational ? (status === 'running' ? 'running' : 'healthy')
    : 'degraded';
  return { hasRun, operational, failed, staleRunning, executionState };
}

export function summarizeFleetStatus(agents = [], now = Date.now()) {
  const list = Array.isArray(agents) ? agents : [];
  const states = list.map((agent) => ({ agent, ...classifyFleetAgent(agent, now) }));
  const scheduledContinuous = states.filter(({ agent }) => Boolean(agent.continuous && agent.schedule));
  const continuous = states.filter(({ agent }) => Boolean(agent.continuous));
  return {
    configuredAgents: list.length,
    configuredActiveAgents: list.filter((agent) => agent.type === 'active').length,
    operationalAgents: states.filter((state) => state.operational).length,
    runningAgents: states.filter((state) => state.agent.status === 'running' && !state.staleRunning).length,
    idleAgents: states.filter((state) => state.agent.status === 'idle' && state.hasRun).length,
    failedAgents: states.filter((state) => state.failed).length,
    degradedAgents: states.filter((state) => state.staleRunning).length,
    neverRunAgents: states.filter((state) => !state.hasRun).length,
    staleRunningAgents: states.filter((state) => state.staleRunning).length,
    continuousAgents: continuous.length,
    scheduledAgents: scheduledContinuous.length,
    continuousHealthy: scheduledContinuous.filter((state) => state.operational).length,
    continuousNeverRun: scheduledContinuous.filter((state) => !state.hasRun).length,
    continuousFailed: scheduledContinuous.filter((state) => state.failed).length,
    continuousDegraded: scheduledContinuous.filter((state) => state.staleRunning).length,
    continuousRunning: scheduledContinuous.filter((state) => state.agent.status === 'running' && !state.staleRunning).length,
    continuousUnscheduled: continuous.filter(({ agent }) => !agent.schedule).length,
  };
}
