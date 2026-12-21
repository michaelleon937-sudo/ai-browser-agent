// agents/learning/failure-playbooks.js
// Failure Taxonomy + Auto-Repair Playbooks.
// Classify failures and apply bounded recovery strategies.

import { nanoid } from 'nanoid';
import { kv } from '../../database/index.js';
import { recordSignal } from '../memory.js';

export const FAILURE_TYPES = Object.freeze({
  STALE_SELECTOR: 'stale_selector',
  RATE_LIMIT: 'rate_limit',
  TIMEOUT: 'timeout',
  NETWORK: 'network',
  BAD_TOOL_CHOICE: 'bad_tool_choice',
  HALLUCINATION: 'hallucination',
  POLICY_BLOCK: 'policy_block',
  VALIDATION: 'validation',
  QA_FAILED: 'qa_failed',
  UNKNOWN: 'unknown',
});

const PLAYBOOKS = {
  [FAILURE_TYPES.STALE_SELECTOR]: {
    name: 'Stale selector recovery',
    steps: [
      'Re-extract page structure / accessibility tree',
      'Retry with alternative selectors (text, role, testid)',
      'Fall back to vision-assisted click if available',
      'Escalate if 3 attempts fail',
    ],
    maxAttempts: 3,
    escalateAfter: 3,
  },
  [FAILURE_TYPES.RATE_LIMIT]: {
    name: 'Rate limit backoff',
    steps: [
      'Exponential backoff (1s, 2s, 4s)',
      'Switch to cached / alternative provider if configured',
      'Defer continuous agent tick',
    ],
    maxAttempts: 4,
    escalateAfter: 4,
  },
  [FAILURE_TYPES.TIMEOUT]: {
    name: 'Timeout recovery',
    steps: [
      'Retry once with longer timeout',
      'Simplify the step (fewer actions)',
      'Split into smaller sub-tasks',
    ],
    maxAttempts: 2,
    escalateAfter: 2,
  },
  [FAILURE_TYPES.NETWORK]: {
    name: 'Network recovery',
    steps: [
      'Retry with backoff',
      'Check allowlist / DNS',
      'Mark source unhealthy temporarily',
    ],
    maxAttempts: 3,
    escalateAfter: 3,
  },
  [FAILURE_TYPES.BAD_TOOL_CHOICE]: {
    name: 'Tool reselection',
    steps: [
      'Re-plan capability with fleet',
      'Pick alternative agent for same capability',
      'Run critique on tool plan',
    ],
    maxAttempts: 2,
    escalateAfter: 2,
  },
  [FAILURE_TYPES.HALLUCINATION]: {
    name: 'Grounding recovery',
    steps: [
      'Require source citations / extracted facts',
      'Re-run research agent',
      'Lower confidence and request human review',
    ],
    maxAttempts: 2,
    escalateAfter: 1,
  },
  [FAILURE_TYPES.POLICY_BLOCK]: {
    name: 'Policy gate',
    steps: [
      'Do not retry blindly',
      'Surface to human approval if allowed',
      'Log for policy review',
    ],
    maxAttempts: 0,
    escalateAfter: 0,
  },
  [FAILURE_TYPES.VALIDATION]: {
    name: 'Validation fix',
    steps: [
      'Apply schema/repair fixes',
      'Re-validate',
      'Escalate if structural',
    ],
    maxAttempts: 2,
    escalateAfter: 2,
  },
  [FAILURE_TYPES.QA_FAILED]: {
    name: 'QA repair',
    steps: [
      'Run bounded self-repair',
      'Re-run QA',
      'Escalate after max repair attempts',
    ],
    maxAttempts: 3,
    escalateAfter: 3,
  },
  [FAILURE_TYPES.UNKNOWN]: {
    name: 'Generic recovery',
    steps: [
      'Retry once',
      'Capture full error context',
      'Escalate',
    ],
    maxAttempts: 1,
    escalateAfter: 1,
  },
};

/**
 * Classify an error message / code into taxonomy.
 */
export function classifyFailure({ error, code, status, context } = {}) {
  const msg = String(error || code || '').toLowerCase();

  if (status === 403 || msg.includes('policy') || msg.includes('forbidden') || msg.includes('not allowed')) {
    return FAILURE_TYPES.POLICY_BLOCK;
  }
  if (msg.includes('selector') || msg.includes('not found') || msg.includes('no node') || msg.includes('stale')) {
    return FAILURE_TYPES.STALE_SELECTOR;
  }
  if (msg.includes('rate limit') || msg.includes('429') || msg.includes('too many requests')) {
    return FAILURE_TYPES.RATE_LIMIT;
  }
  if (msg.includes('timeout') || msg.includes('timed out') || msg.includes('deadline')) {
    return FAILURE_TYPES.TIMEOUT;
  }
  if (msg.includes('network') || msg.includes('econnrefused') || msg.includes('fetch failed') || msg.includes('dns')) {
    return FAILURE_TYPES.NETWORK;
  }
  if (msg.includes('hallucin') || msg.includes('ungrounded') || msg.includes('fabricat')) {
    return FAILURE_TYPES.HALLUCINATION;
  }
  if (msg.includes('validation') || msg.includes('schema') || msg.includes('invalid')) {
    return FAILURE_TYPES.VALIDATION;
  }
  if (msg.includes('qa') || msg.includes('quality')) {
    return FAILURE_TYPES.QA_FAILED;
  }
  if (msg.includes('tool') && (msg.includes('unknown') || msg.includes('invalid tool'))) {
    return FAILURE_TYPES.BAD_TOOL_CHOICE;
  }
  return FAILURE_TYPES.UNKNOWN;
}

export function getPlaybook(failureType) {
  return PLAYBOOKS[failureType] || PLAYBOOKS[FAILURE_TYPES.UNKNOWN];
}

/**
 * Recommend next recovery action given failure + attempt count.
 */
export function recommendRecovery({ error, code, status, attempt = 0, context } = {}) {
  const type = classifyFailure({ error, code, status, context });
  const playbook = getPlaybook(type);
  const attemptNum = Number(attempt) || 0;

  if (type === FAILURE_TYPES.POLICY_BLOCK) {
    return {
      failureType: type,
      playbook: playbook.name,
      action: 'escalate',
      retry: false,
      attempt: attemptNum,
      steps: playbook.steps,
      reason: 'Policy blocks automatic retry',
    };
  }

  if (attemptNum >= playbook.escalateAfter) {
    return {
      failureType: type,
      playbook: playbook.name,
      action: 'escalate',
      retry: false,
      attempt: attemptNum,
      steps: playbook.steps,
      reason: 'Max recovery attempts reached',
    };
  }

  if (attemptNum >= playbook.maxAttempts) {
    return {
      failureType: type,
      playbook: playbook.name,
      action: 'stop',
      retry: false,
      attempt: attemptNum,
      steps: playbook.steps,
      reason: 'Playbook maxAttempts exceeded',
    };
  }

  const step = playbook.steps[Math.min(attemptNum, playbook.steps.length - 1)];
  return {
    failureType: type,
    playbook: playbook.name,
    action: 'retry',
    retry: true,
    attempt: attemptNum + 1,
    nextStep: step,
    steps: playbook.steps,
    reason: step,
  };
}

/**
 * Persist failure event for learning / health.
 */
export function recordFailureEvent({
  journeyId,
  agentId,
  error,
  code,
  status,
  attempt = 0,
  recovery = null,
} = {}) {
  const type = classifyFailure({ error, code, status });
  const id = nanoid(10);
  const event = {
    id,
    journeyId: journeyId || null,
    agentId: agentId || null,
    failureType: type,
    error: String(error || '').slice(0, 500),
    code: code || null,
    status: status || null,
    attempt,
    recovery,
    at: new Date().toISOString(),
  };
  const list = kv.get('learn:failures:recent') || [];
  list.unshift(event);
  kv.set('learn:failures:recent', list.slice(0, 200));

  // Count by type
  const counts = kv.get('learn:failures:counts') || {};
  counts[type] = (counts[type] || 0) + 1;
  kv.set('learn:failures:counts', counts);

  recordSignal({
    agentId: agentId || 'sys-health',
    type: 'health',
    summary: `Failure ${type}: ${String(error || '').slice(0, 120)}`,
    data: event,
    severity: type === FAILURE_TYPES.POLICY_BLOCK ? 'warn' : 'error',
  });

  return event;
}

export function getFailureStats() {
  return {
    counts: kv.get('learn:failures:counts') || {},
    recent: (kv.get('learn:failures:recent') || []).slice(0, 20),
  };
}
