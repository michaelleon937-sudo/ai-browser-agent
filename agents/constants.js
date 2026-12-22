// agents/constants.js
// Shared agent type/status constants; kept separate to avoid registry-definition cycles.
export const AGENT_TYPES = Object.freeze({
  ACTIVE: 'active',
  CONTINUOUS: 'continuous',
  PASSIVE: 'passive',
  ORCHESTRATOR: 'orchestrator',
});

export const AGENT_STATUS = Object.freeze({
  IDLE: 'idle',
  RUNNING: 'running',
  PAUSED: 'paused',
  ERROR: 'error',
  DISABLED: 'disabled',
});
