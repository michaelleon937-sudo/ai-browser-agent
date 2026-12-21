// agents/scratchpad.js
// Shared Working Memory (Scratchpad) for a journey.
// All agents working on the same journey read/write the same whiteboard.

import { nanoid } from 'nanoid';
import { kv } from '../database/index.js';

const PREFIX = 'swarm:scratch:';

function key(journeyId) {
  return `${PREFIX}${journeyId}`;
}

/**
 * Get or create a scratchpad for a journey.
 */
export function getScratchpad(journeyId) {
  if (!journeyId) throw new Error('journeyId required');
  let pad = kv.get(key(journeyId));
  if (!pad) {
    pad = {
      journeyId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      goal: null,
      facts: {},
      artifacts: {},
      decisions: [],
      openQuestions: [],
      confidence: null,
      notes: [],
      version: 1,
    };
    kv.set(key(journeyId), pad);
  }
  return pad;
}

export function updateScratchpad(journeyId, mutator) {
  const pad = getScratchpad(journeyId);
  const next = typeof mutator === 'function' ? mutator({ ...pad }) : { ...pad, ...mutator };
  next.updatedAt = new Date().toISOString();
  next.version = (pad.version || 1) + 1;
  kv.set(key(journeyId), next);
  return next;
}

export function setGoal(journeyId, goal) {
  return updateScratchpad(journeyId, (p) => ({ ...p, goal }));
}

export function writeFact(journeyId, factKey, value, { agentId, confidence } = {}) {
  return updateScratchpad(journeyId, (p) => ({
    ...p,
    facts: {
      ...p.facts,
      [factKey]: {
        value,
        agentId: agentId || null,
        confidence: confidence ?? null,
        at: new Date().toISOString(),
      },
    },
  }));
}

export function writeArtifact(journeyId, name, artifact, { agentId } = {}) {
  return updateScratchpad(journeyId, (p) => ({
    ...p,
    artifacts: {
      ...p.artifacts,
      [name]: {
        ...artifact,
        agentId: agentId || null,
        at: new Date().toISOString(),
      },
    },
  }));
}

export function recordDecision(journeyId, decision, { agentId, confidence, reason } = {}) {
  return updateScratchpad(journeyId, (p) => ({
    ...p,
    decisions: [
      ...(p.decisions || []),
      {
        id: nanoid(8),
        decision,
        reason: reason || null,
        agentId: agentId || null,
        confidence: confidence ?? null,
        at: new Date().toISOString(),
      },
    ].slice(-50),
  }));
}

export function addOpenQuestion(journeyId, question, { agentId } = {}) {
  return updateScratchpad(journeyId, (p) => ({
    ...p,
    openQuestions: [
      ...(p.openQuestions || []),
      { id: nanoid(8), question, agentId: agentId || null, at: new Date().toISOString() },
    ].slice(-30),
  }));
}

export function addNote(journeyId, note, { agentId } = {}) {
  return updateScratchpad(journeyId, (p) => ({
    ...p,
    notes: [
      ...(p.notes || []),
      { id: nanoid(8), note, agentId: agentId || null, at: new Date().toISOString() },
    ].slice(-100),
  }));
}

export function setConfidence(journeyId, confidence, { agentId, reason } = {}) {
  return updateScratchpad(journeyId, (p) => ({
    ...p,
    confidence: {
      value: Number(confidence),
      agentId: agentId || null,
      reason: reason || null,
      at: new Date().toISOString(),
    },
  }));
}

/** Snapshot suitable for prompts / LLM context */
export function scratchpadContext(journeyId) {
  const pad = getScratchpad(journeyId);
  return {
    goal: pad.goal,
    facts: pad.facts,
    artifactKeys: Object.keys(pad.artifacts || {}),
    recentDecisions: (pad.decisions || []).slice(-8),
    openQuestions: pad.openQuestions || [],
    confidence: pad.confidence,
    recentNotes: (pad.notes || []).slice(-10),
  };
}
