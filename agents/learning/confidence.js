// agents/learning/confidence.js
// Confidence Calibration.
// Agents report confidence; system decides escalate-to-human, handoff, or proceed.

import { setConfidence as setScratchConfidence, addOpenQuestion } from '../scratchpad.js';

export const CONFIDENCE_THRESHOLDS = Object.freeze({
  PROCEED: 0.7,
  HANDOFF_OR_RESEARCH: 0.45,
  ESCALATE_HUMAN: 0.3,
});

/**
 * Normalize various confidence inputs to 0..1
 */
export function normalizeConfidence(value) {
  if (value == null) return null;
  const n = Number(value);
  if (Number.isNaN(n)) return null;
  if (n > 1 && n <= 100) return n / 100;
  return Math.max(0, Math.min(1, n));
}

/**
 * Decide next action from confidence.
 */
export function calibrateAction({
  confidence,
  hasCritic = true,
  hasResearchAvailable = true,
  requiresExternalSideEffect = false,
} = {}) {
  const c = normalizeConfidence(confidence);
  if (c == null) {
    return {
      action: 'proceed_with_caution',
      confidence: null,
      reason: 'No confidence provided',
      requireApproval: requiresExternalSideEffect,
    };
  }

  if (c < CONFIDENCE_THRESHOLDS.ESCALATE_HUMAN) {
    return {
      action: 'escalate_human',
      confidence: c,
      reason: 'Confidence below escalate threshold',
      requireApproval: true,
    };
  }

  if (c < CONFIDENCE_THRESHOLDS.HANDOFF_OR_RESEARCH) {
    if (hasResearchAvailable) {
      return {
        action: 'reinforce_research',
        confidence: c,
        reason: 'Low confidence — run additional research',
        requireApproval: requiresExternalSideEffect,
      };
    }
    if (hasCritic) {
      return {
        action: 'run_critique',
        confidence: c,
        reason: 'Low confidence — run critique loop',
        requireApproval: requiresExternalSideEffect,
      };
    }
    return {
      action: 'escalate_human',
      confidence: c,
      reason: 'Low confidence and no reinforcement path',
      requireApproval: true,
    };
  }

  if (c < CONFIDENCE_THRESHOLDS.PROCEED) {
    return {
      action: 'proceed_with_critique',
      confidence: c,
      reason: 'Medium confidence — critique recommended',
      requireApproval: requiresExternalSideEffect,
    };
  }

  return {
    action: 'proceed',
    confidence: c,
    reason: 'Confidence sufficient',
    requireApproval: requiresExternalSideEffect,
  };
}

/**
 * Combine multiple confidence signals (agents, critique score, pattern match).
 */
export function combineConfidences(signals = []) {
  const nums = signals.map(normalizeConfidence).filter((n) => n != null);
  if (!nums.length) return null;
  // Weighted toward the minimum (conservative)
  const min = Math.min(...nums);
  const avg = nums.reduce((a, b) => a + b, 0) / nums.length;
  return Number(((min * 0.6) + (avg * 0.4)).toFixed(3));
}

export function applyConfidenceToJourney(journeyId, confidence, { agentId, reason } = {}) {
  const c = normalizeConfidence(confidence);
  if (journeyId && c != null) {
    setScratchConfidence(journeyId, c, { agentId, reason });
    if (c < CONFIDENCE_THRESHOLDS.HANDOFF_OR_RESEARCH) {
      addOpenQuestion(journeyId, `Low confidence (${c}): ${reason || 'needs reinforcement'}`, { agentId });
    }
  }
  return calibrateAction({ confidence: c });
}
