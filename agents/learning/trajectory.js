// agents/learning/trajectory.js
// Trajectory Memory + Success Patterns.
// Successful journeys are stored so the fleet can reuse patterns.

import { nanoid } from 'nanoid';
import { kv } from '../../database/index.js';

const TRAJ_PREFIX = 'learn:traj:';
const SUCCESS_INDEX = 'learn:traj:success-index';
const PATTERN_PREFIX = 'learn:pattern:';

/**
 * Record a completed journey trajectory.
 */
export function recordTrajectory({
  journeyId,
  goal,
  classification,
  capabilities = [],
  agentSequence = [],
  success = false,
  score = null,
  durationMs = null,
  metadata = {},
} = {}) {
  const id = journeyId || nanoid(12);
  const traj = {
    id,
    journeyId: id,
    goal: goal || null,
    classification: classification || null,
    capabilities,
    agentSequence,
    success: Boolean(success),
    score: score != null ? Number(score) : null,
    durationMs,
    metadata,
    at: new Date().toISOString(),
  };

  kv.set(`${TRAJ_PREFIX}${id}`, traj);

  if (traj.success) {
    const index = kv.get(SUCCESS_INDEX) || [];
    index.unshift(id);
    kv.set(SUCCESS_INDEX, index.slice(0, 300));
    updatePatternsFromTrajectory(traj);
  }

  return traj;
}

export function getTrajectory(id) {
  return kv.get(`${TRAJ_PREFIX}${id}`) || null;
}

export function listSuccessfulTrajectories({ limit = 50 } = {}) {
  const index = kv.get(SUCCESS_INDEX) || [];
  return index.slice(0, limit).map((id) => getTrajectory(id)).filter(Boolean);
}

/**
 * Extract lightweight patterns: capability sequences that succeeded.
 */
function updatePatternsFromTrajectory(traj) {
  const seq = (traj.capabilities || []).join('>');
  if (!seq) return;
  const key = `${PATTERN_PREFIX}cap:${seq}`;
  const existing = kv.get(key) || { sequence: traj.capabilities, successes: 0, totalScore: 0, examples: [] };
  existing.successes += 1;
  existing.totalScore += traj.score != null ? traj.score : 1;
  existing.avgScore = existing.totalScore / existing.successes;
  existing.examples = [traj.id, ...(existing.examples || [])].slice(0, 10);
  existing.updatedAt = new Date().toISOString();
  kv.set(key, existing);

  // Goal keyword patterns (very lightweight)
  const words = String(traj.goal || '')
    .toLowerCase()
    .split(/\W+/)
    .filter((w) => w.length > 3)
    .slice(0, 6);
  for (const w of words) {
    const gk = `${PATTERN_PREFIX}goal:${w}`;
    const g = kv.get(gk) || { word: w, successes: 0, sequences: {} };
    g.successes += 1;
    g.sequences[seq] = (g.sequences[seq] || 0) + 1;
    g.updatedAt = new Date().toISOString();
    kv.set(gk, g);
  }
}

/**
 * Suggest capability sequence based on past successes for similar goals.
 */
export function suggestPatternForGoal(goal = '') {
  const words = String(goal)
    .toLowerCase()
    .split(/\W+/)
    .filter((w) => w.length > 3);

  const votes = new Map(); // sequence string -> score

  for (const w of words) {
    const g = kv.get(`${PATTERN_PREFIX}goal:${w}`);
    if (!g?.sequences) continue;
    for (const [seq, count] of Object.entries(g.sequences)) {
      votes.set(seq, (votes.get(seq) || 0) + count);
    }
  }

  // Also consider global top patterns
  // (we don't list all keys; rely on goal words + recent successes)
  const recent = listSuccessfulTrajectories({ limit: 20 });
  for (const t of recent) {
    const seq = (t.capabilities || []).join('>');
    if (seq) votes.set(seq, (votes.get(seq) || 0) + 0.5);
  }

  const ranked = [...votes.entries()].sort((a, b) => b[1] - a[1]);
  if (!ranked.length) return null;

  const best = ranked[0][0];
  return {
    sequence: best.split('>').filter(Boolean),
    score: ranked[0][1],
    alternatives: ranked.slice(1, 4).map(([seq, score]) => ({
      sequence: seq.split('>'),
      score,
    })),
  };
}

export function getPatternStats(sequence) {
  const seq = Array.isArray(sequence) ? sequence.join('>') : sequence;
  return kv.get(`${PATTERN_PREFIX}cap:${seq}`) || null;
}
