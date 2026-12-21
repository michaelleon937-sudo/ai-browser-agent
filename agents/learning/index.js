// agents/learning/index.js
// Self-Improving / Learning System facade.

export {
  recordTrajectory,
  getTrajectory,
  listSuccessfulTrajectories,
  suggestPatternForGoal,
  getPatternStats,
} from './trajectory.js';

export {
  DEFAULT_STRATEGIES,
  ensureStrategies,
  recordStrategyOutcome,
  getActiveStrategy,
  listStrategies,
  pickStrategy,
} from './strategy.js';

export {
  CONFIDENCE_THRESHOLDS,
  normalizeConfidence,
  calibrateAction,
  combineConfidences,
  applyConfidenceToJourney,
} from './confidence.js';

export {
  FAILURE_TYPES,
  classifyFailure,
  getPlaybook,
  recommendRecovery,
  recordFailureEvent,
  getFailureStats,
} from './failure-playbooks.js';
