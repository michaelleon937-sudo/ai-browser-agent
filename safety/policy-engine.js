// safety/policy-engine.js
// Human-in-the-loop Policy Engine — when to require approval by value/risk/tier.

import { requiresApproval as baseRequiresApproval } from '../control/policy.js';

export const CLIENT_TIERS = Object.freeze({
  STANDARD: 'standard',
  PREFERRED: 'preferred',
  ENTERPRISE: 'enterprise',
  INTERNAL: 'internal',
});

export const RISK_LEVELS = Object.freeze({
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
  CRITICAL: 'critical',
});

/** Tools always high-risk */
const HIGH_RISK_TOOLS = new Set([
  'outreach.send_approved',
  'client_delivery.send_approved',
  'website.deploy',
  'render.deploy',
  'crm.send_invoice',
  'commercial.send_quote',
  'payment.create',
  'browser.click',
  'browser.type',
]);

/**
 * Estimate risk from tool + context.
 */
export function estimateRisk({ toolName, args = {}, clientTier = CLIENT_TIERS.STANDARD, valueUsd = 0 } = {}) {
  if (HIGH_RISK_TOOLS.has(toolName)) {
    if (valueUsd >= 5000 || clientTier === CLIENT_TIERS.ENTERPRISE) return RISK_LEVELS.CRITICAL;
    return RISK_LEVELS.HIGH;
  }
  if (baseRequiresApproval(toolName)) return RISK_LEVELS.MEDIUM;
  if (valueUsd >= 1000) return RISK_LEVELS.MEDIUM;
  return RISK_LEVELS.LOW;
}

/**
 * Decide whether human approval is required.
 */
export function requiresHumanApproval({
  toolName,
  args = {},
  clientTier = CLIENT_TIERS.STANDARD,
  valueUsd = 0,
  dryRun = false,
} = {}) {
  if (dryRun) {
    return { required: false, reason: 'dry_run_mode', risk: RISK_LEVELS.LOW };
  }

  if (baseRequiresApproval(toolName) && args.approved !== true) {
    return {
      required: true,
      reason: 'tool_policy_requires_approval',
      risk: estimateRisk({ toolName, args, clientTier, valueUsd }),
    };
  }

  const risk = estimateRisk({ toolName, args, clientTier, valueUsd });

  if (risk === RISK_LEVELS.CRITICAL) {
    return { required: true, reason: 'critical_risk', risk };
  }
  if (risk === RISK_LEVELS.HIGH && clientTier !== CLIENT_TIERS.INTERNAL) {
    return { required: true, reason: 'high_risk_external', risk };
  }
  if (valueUsd >= 2000 && args.approved !== true) {
    return { required: true, reason: 'high_value_threshold', risk, valueUsd };
  }

  return { required: false, reason: 'within_policy', risk };
}

/**
 * Evaluate a full action for the control plane.
 */
export function evaluateActionPolicy(input) {
  const decision = requiresHumanApproval(input);
  return {
    allow: !decision.required || input.args?.approved === true,
    ...decision,
    toolName: input.toolName,
    at: new Date().toISOString(),
  };
}
