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

const UNSAFE_RECOVERY = /captcha|mfa|multi-factor|two-factor|access denied|forbidden|login wall|paywall bypass/i;

/**
 * Execute a bounded heal against a page adapter.
 * Stops immediately on access-control failures and when validation is uncertain.
 * Does not click, navigate, or retry unless `page.tryLocator` is supplied.
 */
export async function executeBrowserHeal({
  error,
  failedSelector = null,
  textHint = null,
  roleHint = null,
  testId = null,
  page = null,
  validate = null,
  maxAttempts = 3,
  journeyId = null,
  agentId = 'browser-core',
} = {}) {
  const message = String(error || '');
  if (UNSAFE_RECOVERY.test(message)) {
    return {
      ok: false,
      status: 'stopped_unsafe',
      reason: 'Refusing to bypass CAPTCHA, MFA, or an access control.',
      attempts: [],
    };
  }

  const plan = healBrowserFailure({
    error,
    failedSelector,
    textHint,
    roleHint,
    testId,
    journeyId,
    agentId,
    attempt: 0,
  });

  if (typeof page?.tryLocator !== 'function') {
    return {
      ok: false,
      status: 'plan_only',
      reason: 'Recovery was planned but not executed because no page adapter was supplied.',
      plan,
      attempts: [],
    };
  }

  const limit = Math.max(1, Math.min(Number(maxAttempts) || 3, 3));
  const locators = (plan.locators || []).filter((locator) => locator && locator.type !== 'vision').slice(0, limit);
  const attempts = [];

  for (const locator of locators) {
    let result;
    try {
      result = await page.tryLocator(locator);
    } catch (err) {
      attempts.push({ locator, ok: false, error: err?.message || 'locator_threw' });
      continue;
    }
    if (!result?.ok) {
      attempts.push({ locator, ok: false, error: result?.error || 'locator_miss' });
      continue;
    }
    const verdict = typeof validate === 'function'
      ? await validate(result.state)
      : { ok: false, uncertain: true, reason: 'no_validator' };
    if (verdict?.uncertain) {
      attempts.push({ locator, ok: false, uncertain: true, error: verdict.reason || 'uncertain' });
      return { ok: false, status: 'stopped_uncertain', attempts, plan };
    }
    if (verdict?.ok) {
      attempts.push({ locator, ok: true });
      return { ok: true, status: 'recovered', attempts, state: result.state, plan };
    }
    attempts.push({ locator, ok: false, error: verdict?.reason || 'validation_failed' });
  }

  return { ok: false, status: 'exhausted', attempts, plan };
}

