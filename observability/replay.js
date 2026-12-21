// observability/replay.js
// Replay Mode — reconstruct a journey step-by-step for debugging + training.

import { kv } from '../database/index.js';
import { getTrace } from './tracing.js';
import { getEvaluationForJourney } from './evaluation.js';
import { getJourneyMessages } from '../agents/messaging.js';
import { getScratchpad } from '../agents/scratchpad.js';
import { getTrajectory } from '../agents/learning/trajectory.js';

const REPLAY_PREFIX = 'obs:replay:';

/**
 * Build a full replay package for a journey.
 */
export function buildReplay(journeyId) {
  if (!journeyId) throw new Error('journeyId required');

  const trace = getTrace(journeyId);
  const evaluation = getEvaluationForJourney(journeyId);
  const messages = getJourneyMessages(journeyId, { limit: 200 });
  let scratchpad = null;
  try { scratchpad = getScratchpad(journeyId); } catch {}
  const trajectory = getTrajectory(journeyId);

  // Ordered timeline from spans + messages
  const timeline = [];

  if (trace?.spans) {
    for (const span of trace.spans) {
      timeline.push({
        at: span.startedAt,
        type: 'span_start',
        kind: span.kind,
        name: span.name,
        spanId: span.spanId,
        attributes: span.attributes,
      });
      for (const ev of span.events || []) {
        timeline.push({
          at: ev.at,
          type: 'span_event',
          name: ev.name,
          spanId: span.spanId,
          attributes: ev.attributes,
        });
      }
      if (span.endedAt) {
        timeline.push({
          at: span.endedAt,
          type: 'span_end',
          kind: span.kind,
          name: span.name,
          spanId: span.spanId,
          status: span.status,
          latencyMs: span.latencyMs,
          costUsd: span.costUsd,
          tokens: span.tokens,
          error: span.error || null,
        });
      }
    }
  }

  for (const msg of messages) {
    timeline.push({
      at: msg.at,
      type: 'message',
      messageType: msg.type,
      from: msg.from,
      to: msg.to,
      subject: msg.subject,
      confidence: msg.confidence,
    });
  }

  timeline.sort((a, b) => String(a.at).localeCompare(String(b.at)));

  const replay = {
    journeyId,
    builtAt: new Date().toISOString(),
    summary: {
      spanCount: trace?.spans?.length || 0,
      messageCount: messages.length,
      totalCostUsd: trace?.totalCostUsd || 0,
      totalTokens: trace?.totalTokens || 0,
      totalLatencyMs: trace?.totalLatencyMs || 0,
      evaluationGrade: evaluation?.grade || null,
      evaluationOverall: evaluation?.overall || null,
      trajectorySuccess: trajectory?.success ?? null,
    },
    trace,
    evaluation,
    scratchpad,
    trajectory,
    messages,
    timeline,
  };

  kv.set(`${REPLAY_PREFIX}${journeyId}`, replay);
  return replay;
}

export function getReplay(journeyId) {
  return kv.get(`${REPLAY_PREFIX}${journeyId}`) || null;
}

/**
 * Step through replay one event at a time (for UI / training).
 */
export function getReplayStep(journeyId, stepIndex = 0) {
  const replay = getReplay(journeyId) || buildReplay(journeyId);
  const timeline = replay.timeline || [];
  const idx = Math.max(0, Math.min(stepIndex, timeline.length - 1));
  return {
    journeyId,
    stepIndex: idx,
    totalSteps: timeline.length,
    event: timeline[idx] || null,
    hasNext: idx < timeline.length - 1,
    hasPrev: idx > 0,
    summary: replay.summary,
  };
}
