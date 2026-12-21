// miracle/self-healing-browser.js
// Self-Healing Browser Automation — recovery when selectors fail.

import { classifyFailure, recommendRecovery, FAILURE_TYPES } from '../agents/learning/failure-playbooks.js';
import { recordFailureEvent } from '../agents/learning/failure-playbooks.js';

/**
 * Build alternative locator strategies from a failed selector + page hints.
 */
export function buildRecoveryLocators({ failedSelector, textHint, roleHint, testId } = {}) {
  const strategies = [];
  if (testId) strategies.push({ type: 'testid', value: testId });
  if (roleHint) strategies.push({ type: 'role', value: roleHint });
  if (textHint) {
    strategies.push({ type: 'text', value: textHint });
    strategies.push({ type: 'css', value: `text=${JSON.stringify(textHint)}` });
  }
  if (failedSelector) {
    strategies.push({ type: 'css', value: failedSelector });
    // soft variants
    if (failedSelector.startsWith('#')) {
      strategies.push({ type: 'css', value: `[id="${failedSelector.slice(1)}"]` });
    }
  }
  strategies.push({ type: 'vision', value: 'use screenshot + vision model to locate element' });
  return strategies;
}

/**
 * Recommend self-healing action after a browser failure.
 */
export function healBrowserFailure({
  error,
  failedSelector = null,
  textHint = null,
  roleHint = null,
  testId = null,
  attempt = 0,
  journeyId = null,
  agentId = 'browser-core',
} = {}) {
  const failureType = classifyFailure({ error });
  const recovery = recommendRecovery({ error, attempt });
  const locators = buildRecoveryLocators({ failedSelector, textHint, roleHint, testId });

  const plan = {
    failureType,
    recovery,
    locators,
    actions: [],
  };

  if (failureType === FAILURE_TYPES.STALE_SELECTOR || /selector|not found|no node/i.test(String(error))) {
    plan.actions.push(
      { step: 1, do: 'retry_with_alt_locator', locator: locators[0] },
      { step: 2, do: 'retry_with_alt_locator', locator: locators[1] || locators[0] },
      { step: 3, do: 'reextract_dom_or_ax_tree' },
      { step: 4, do: 'vision_assisted_click', locator: locators.find((l) => l.type === 'vision') },
    );
  } else if (failureType === FAILURE_TYPES.TIMEOUT) {
    plan.actions.push(
      { step: 1, do: 'increase_timeout_and_retry' },
      { step: 2, do: 'simplify_action_chain' },
    );
  } else {
    plan.actions.push({ step: 1, do: 'follow_playbook', playbook: recovery.playbook });
  }

  recordFailureEvent({
    journeyId,
    agentId,
    error,
    attempt,
    recovery: { ...recovery, locatorsCount: locators.length },
  });

  return plan;
}

/**
 * Decide if healing should continue or escalate.
 */
export function shouldEscalateHealing(healPlan, attempt) {
  if (!healPlan?.recovery) return true;
  if (!healPlan.recovery.retry) return true;
  if (attempt >= (healPlan.recovery.attempt || 3)) return true;
  return false;
}
