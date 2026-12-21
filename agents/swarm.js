// agents/swarm.js
// Swarm Intelligence facade — single entry for collaboration primitives.

export {
  sendMessage,
  requestAgentWork,
  replyWithResult,
  handoff,
  getJourneyMessages,
  getAgentInbox,
  onAgentMessage,
  MESSAGE_TYPES,
} from './messaging.js';

export {
  getScratchpad,
  updateScratchpad,
  setGoal,
  writeFact,
  writeArtifact,
  recordDecision,
  addOpenQuestion,
  addNote,
  setConfidence,
  scratchpadContext,
} from './scratchpad.js';

export {
  DEFAULT_HANDOFF_GRAPH,
  CAPABILITY_PRIMARY,
  resolveNextHandoffs,
  buildHandoffPath,
  performHandoff,
  suggestPathForGoal,
} from './handoff-graph.js';

export {
  critiquePlan,
  judgeDebate,
  runDebateCycle,
  getDebate,
} from './critique.js';

/**
 * High-level: prepare a swarm-aware plan for a goal.
 */
export function planWithSwarm({ goal, journeyId, confidence = 0.6 } = {}) {
  const { suggestPathForGoal, buildHandoffPath } = require('./handoff-graph.js');
  const path = suggestPathForGoal(goal || '');
  const { runDebateCycle } = require('./critique.js');
  const { setGoal, setConfidence } = require('./scratchpad.js');

  if (journeyId) {
    setGoal(journeyId, goal);
    setConfidence(journeyId, confidence, { agentId: 'orchestrator-main', reason: 'initial' });
  }

  const draftPlan = {
    goal,
    capabilities: path.capabilities,
    steps: path.path.map((p) => ({
      capability: p.capability,
      agentId: p.agentId,
      reason: p.reason,
      status: 'pending',
    })),
    agentSequence: path.agentIds,
    confidence,
  };

  const debate = runDebateCycle({
    journeyId,
    plan: draftPlan,
    context: { goal },
  });

  return {
    path,
    draftPlan,
    debate,
    finalPlan: debate.finalPlan,
  };
}
