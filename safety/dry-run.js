// safety/dry-run.js
// Simulation / Dry-run Mode — execute plans without external side-effects.

import { nanoid } from 'nanoid';
import { kv } from '../database/index.js';
import { createExecutionPlan } from '../orchestration/supervisor.js';
import { classifyInboundMessage } from '../integrations/message-classification.js';

const DRY_PREFIX = 'safety:dryrun:';

/** Tools that would cause side effects — blocked/simulated in dry-run */
export const SIDE_EFFECT_TOOLS = new Set([
  'browser.click',
  'browser.type',
  'outreach.send_approved',
  'client_delivery.send_approved',
  'website.deploy',
  'render.deploy',
  'crm.send_invoice',
  'commercial.send_quote',
  'payment.create',
  'github.modify_file',
  'composio.hubspot.create_contact',
  'composio.calendar.create_event',
]);

export function isSideEffectTool(toolName) {
  return SIDE_EFFECT_TOOLS.has(String(toolName || ''));
}

/**
 * Run a simulated journey: plan + debate path + fake step results, no mutations.
 */
export async function runDryRunJourney(input = {}) {
  const dryRunId = nanoid(12);
  const subject = input.subject || '';
  const body = input.body || input.goal || '';
  const classification = classifyInboundMessage({ subject, body });
  const extracted = classification.extracted || {};

  const plan = createExecutionPlan({
    classification,
    extracted,
    goal: input.goal || body,
    journeyId: dryRunId,
  });

  const simulatedSteps = (plan.steps || []).map((step) => ({
    capability: step.capability,
    status: 'simulated_success',
    result: {
      ok: true,
      dryRun: true,
      capability: step.capability,
      note: 'No side effects executed',
    },
  }));

  const blockedTools = [...SIDE_EFFECT_TOOLS].filter((t) =>
    (plan.capabilities || []).some((c) => t.includes(c) || c.includes(t.split('.')[0])),
  );

  const report = {
    dryRunId,
    mode: 'dry_run',
    ok: true,
    classification,
    plan: {
      planId: plan.planId,
      capabilities: plan.capabilities,
      fleet: plan.fleet,
      swarm: plan.swarm
        ? { decision: plan.swarm.debate?.decision, path: plan.swarm.path?.agentIds }
        : null,
    },
    simulatedSteps,
    sideEffectsBlocked: true,
    wouldHaveBlockedTools: blockedTools,
    requiresHumanApprovalIfLive: true,
    at: new Date().toISOString(),
  };

  kv.set(`${DRY_PREFIX}${dryRunId}`, report);
  const index = kv.get('safety:dryrun:index') || [];
  index.unshift(dryRunId);
  kv.set('safety:dryrun:index', index.slice(0, 100));

  return report;
}

export function getDryRun(dryRunId) {
  return kv.get(`${DRY_PREFIX}${dryRunId}`) || null;
}

/**
 * Wrap a tool invocation: in dry-run, return simulated result instead of executing.
 */
export function maybeDryRunTool(toolName, args = {}, { dryRun = false } = {}) {
  if (!dryRun) return null;
  if (!isSideEffectTool(toolName)) {
    return { simulated: false, note: 'read-only tool allowed in dry-run' };
  }
  return {
    simulated: true,
    ok: true,
    dryRun: true,
    toolName,
    argsPreview: JSON.stringify(args).slice(0, 200),
    note: 'Side-effect suppressed in dry-run mode',
  };
}
