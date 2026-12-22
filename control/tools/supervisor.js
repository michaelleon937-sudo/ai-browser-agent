// control/tools/supervisor.js
// Control API surface for the autonomous supervisor.

import {
  runAutonomousJourney,
  createExecutionPlan,
  commandCenterQuestions,
  CAPABILITIES,
  LIFECYCLE_STATES,
} from '../../orchestration/supervisor.js';
import { selectCapabilities } from '../../orchestration/capabilities.js';
import { classifyInboundMessage } from '../../integrations/message-classification.js';
import { planObjective, validateObjectivePlan, runObjective, buildObjectivePlanFromProposal, listDefaultSpecialists } from '../../orchestration/objective-engine.js';
import { planWithFleet, getAgent } from '../../agents/fleet.js';
import { createResearchJob, getResearchJob } from '../../agents/research-jobs.js';

export const supervisorTools = {
  async 'supervisor.classify'(args = {}) {
    const result = classifyInboundMessage({
      subject: args.subject || '',
      body: args.body || args.text || '',
    });
    return { ok: true, ...result };
  },
  async 'supervisor.plan'(args = {}) {
    if (args.objectiveDriven === true || args.objective) {
      const plan = planObjective({ objective: args.objective || args.goal || args.body, prospectId: args.prospectId, businessName: args.businessName, maxSteps: args.maxSteps });
      const validation = validateObjectivePlan(plan);
      if (!validation.ok) throw new Error(validation.reason);
      return { ok: true, objectiveDriven: true, plan, validation, specialists: listDefaultSpecialists() };
    }
    const classification = args.classification
      ? { classification: args.classification, extracted: args.extracted || {} }
      : classifyInboundMessage({ subject: args.subject || '', body: args.body || args.goal || '' });
    const plan = createExecutionPlan({
      classification,
      extracted: classification.extracted,
      goal: args.goal || args.body,
    });
    return { ok: true, plan, capabilities: plan.capabilities, specialists: listDefaultSpecialists() };
  },
  async 'supervisor.execute_objective'(args = {}, ctx = {}) {
    if (ctx.approvalVerified !== true) throw new Error('supervisor.execute_objective requires explicit approval.');
    const objective = String(args.objective || args.goal || args.body || '').trim();
    if (!objective) throw new Error('objective is required');
    const maxSteps = Math.max(2, Math.min(Number(args.maxSteps) || 8, 12));
    const plan = Array.isArray(args.plan?.steps)
      ? buildObjectivePlanFromProposal({ objective, proposedSteps: args.plan.steps, maxSteps })
      : planObjective({ objective, prospectId: args.prospectId, businessName: args.businessName, maxSteps });
    const validation = validateObjectivePlan(plan);
    if (!validation.ok) throw new Error(validation.reason);
    // Outer approval authorizes the bounded objective only. Per-step external
    // side effects remain independently gated and are never blanket-approved.
    const result = await runObjective({
      objective, plan, taskId: args.resume === true ? String(args.taskId || '') : undefined,
      resume: args.resume === true, maxSteps, approvedStepIds: [],
    });
    return { ...result, ok: result.status === 'COMPLETED' || result.status === 'AWAITING_APPROVAL', externalSideEffect: result.externalSideEffect === true };
  },
  async 'supervisor.research'(args = {}) {
    const rawUrl = String(args.url || '').trim();
    const url = new URL(rawUrl);
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
    const privateHost = host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')
      || host === 'metadata.google.internal' || /^127\./.test(host) || /^10\./.test(host)
      || /^192\.168\./.test(host) || /^169\.254\./.test(host) || /^0\./.test(host)
      || /^100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\./.test(host)
      || /^198\.18\./.test(host) || /^172\.(1[6-9]|2[0-9]|3[01])\./.test(host)
      || host === '::1' || host.includes('::ffff:127.') || (host.includes(':') && (host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:')));
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || privateHost) throw new Error('Research URL must be a public http(s) address.');
    url.search = '';
    url.hash = '';
    const goal = String(args.goal || args.purpose || `Research ${url.hostname}`).trim().slice(0, 2000);
    const purpose = String(args.purpose || '').trim().slice(0, 1000);
    const maxAgents = Math.min(8, Math.max(1, Number(args.maxAgents) || 6));
    const maxSteps = Math.min(12, Math.max(4, Number(args.maxSteps) || 8));
    const plan = planWithFleet({ goal: `${goal} ${url.toString()}` });
    const selected = plan.recommendedSequence.slice(0, maxAgents).map((id) => getAgent(id)).filter(Boolean);
    if (!selected.length) throw new Error('No research-capable fleet agents are registered.');
    const job = createResearchJob({
      url: url.toString(), goal, purpose, plan,
      agents: selected.map((agent) => ({ id: agent.id, name: agent.name, type: agent.type, description: agent.description, capabilities: agent.capabilities })),
      maxSteps,
    });
    return { ok: true, status: job.status, jobId: job.id, url: job.url, agentCount: job.totalAgents, agents: job.agents.map(({ id, name, type, status }) => ({ id, name, type, status })), plan: job.plan };
  },
  async 'supervisor.research.status'(args = {}) {
    const job = getResearchJob(String(args.jobId || ''));
    if (!job) throw new Error('Research job not found for this tenant.');
    return { ok: true, job };
  },
  async 'supervisor.run_journey'(args = {}, ctx = {}) {
    const result = await runAutonomousJourney(
      {
        subject: args.subject,
        body: args.body || args.goal || args.objective,
        goal: args.goal || args.objective,
        objective: args.objectiveDriven === true ? (args.objective || args.goal || args.body) : undefined,
        objectiveDriven: args.objectiveDriven === true,
        prospectId: args.prospectId,
        businessName: args.businessName,
        maxSteps: args.maxSteps,
        approved: Boolean(ctx.approvalVerified),
      },
      { maxRepairAttempts: args.maxRepairAttempts },
    );
    return { ok: result.ok, ...result, externalSideEffect: Boolean(ctx.approvalVerified) };
  },
  async 'supervisor.capabilities'(args = {}) {
    const specialists = listDefaultSpecialists();
    return {
      ok: true,
      agentCount: specialists.length,
      specialists,
      capabilities: Object.values(CAPABILITIES),
      selected: selectCapabilities({
        classification: args.classification,
        requestedService: args.requestedService,
        goal: args.goal,
      }),
      lifecycleStates: Object.values(LIFECYCLE_STATES),
      commandCenter: commandCenterQuestions(),
    };
  },
};
