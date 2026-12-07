// Objective-driven orchestration. Existing domain modules remain the executors;
// this layer adds specialist assignment and bounded dependency-aware scheduling.
// It never sends, charges, deploys, or bypasses existing approval gates.

import { nanoid } from 'nanoid';
import { qualifyClient, buildWhatsAppPresentation, revenueIntelligence } from '../integrations/client-revenue-intelligence.js';
import { getFollowUps, runOpportunityRadar } from '../integrations/business-growth.js';
import { getClientIntelligence, generateBusinessAnalystBrief } from '../integrations/client-intelligence.js';
import { generateWebsite } from '../integrations/website-gen.js';
import { createCreativeProject, validateCreativeProject } from '../creative-engine/index.js';
import { CAPABILITIES, selectCapabilities } from './capabilities.js';
import { createAgentRegistry } from './agent-registry.js';
import { runTaskGraph, validateTaskGraph } from './task-graph.js';

const clean = (value) => String(value ?? '').trim();
const lower = (value) => clean(value).toLowerCase();
const any = (source, words) => words.some((word) => source.includes(word));

const defs = {
  'client.intelligence': { capability: 'client_intelligence', run: qualifyClient },
  'client.whatsapp_presentation': { capability: 'presentation', run: buildWhatsAppPresentation },
  'revenue.intelligence': { capability: 'revenue_intelligence', run: revenueIntelligence },
  'crm.customer_360': { capability: 'customer_360', run: getClientIntelligence },
  'growth.opportunity_radar': { capability: 'opportunity_radar', run: runOpportunityRadar },
  'growth.follow_ups': { capability: 'follow_up', run: getFollowUps },
  'bi.analyst_brief': { capability: 'business_analysis', run: generateBusinessAnalystBrief },
  'website.generate': {
    capability: 'website',
    run: (args) => generateWebsite({
      prospectName: args.prospectName || args.businessName || 'Client Project',
      businessType: args.businessType || args.industry || 'professional',
      location: args.location || '',
      websiteGoal: args.websiteGoal || args.description || 'Professional business website',
      brandStyle: args.brandStyle || 'modern',
      services: args.services || [],
      sections: args.sections,
      contactInformation: args.contactInformation || {},
      callToAction: args.callToAction,
    }),
  },
  'creative.create': {
    capability: 'creative',
    run: (args) => {
      const project = createCreativeProject({
        ...args,
        type: args.type || args.channel || 'graphic',
        description: args.description || args.objective || 'Creative project brief',
      });
      const validation = validateCreativeProject(project);
      return { ok: validation.passed !== false, project, validation, rendered: false, published: false };
    },
  },
};

function createDefaultAgentRegistry() {
  const grouped = new Map();
  for (const [tool, definition] of Object.entries(defs)) {
    const capability = definition.capability;
    if (!grouped.has(capability)) grouped.set(capability, {});
    grouped.get(capability)[tool] = (args, context) => definition.run(args, context);
  }
  return createAgentRegistry([...grouped].map(([capability, handlers]) => ({
    id: `specialist_${capability}`,
    name: capability.replaceAll('_', ' '),
    description: `Bounded specialist for ${capability.replaceAll('_', ' ')} operations`,
    capabilities: [capability],
    allowedTools: Object.keys(handlers),
    handlers,
    maxConcurrent: 1,
  })));
}

const defaultRegistry = createDefaultAgentRegistry();

export function classifyObjective(objective = '') {
  const goal = lower(objective);
  if (any(goal, ['revenue', 'sales', 'sell', 'close', 'grow income', 'increase income'])) return 'REVENUE_GROWTH';
  if (any(goal, ['lead', 'prospect', 'qualif', 'client', 'customer', 'proposal', 'present'])) return 'CLIENT_REVENUE';
  if (any(goal, ['website', 'landing page', 'web site'])) return 'WEBSITE_DELIVERY';
  if (any(goal, ['creative', 'design', 'video', '3d', 'brand', 'logo', 'poster', 'flyer'])) return 'CREATIVE_DELIVERY';
  if (any(goal, ['analy', 'report', 'business health', 'performance', 'funnel'])) return 'BUSINESS_ANALYSIS';
  return 'GENERAL_BUSINESS';
}

function makeStep(tool, args, dependsOn = [], reason = []) {
  const definition = defs[tool];
  return {
    id: `step_${nanoid(8)}`,
    tool,
    args,
    dependsOn,
    capability: definition?.capability || tool,
    agentId: definition ? defaultRegistry.resolve({ capability: definition.capability, tool }) : 'supervisor',
    reason,
  };
}

export function planObjective({ objective, prospectId, businessName, maxSteps = 8 } = {}) {
  const goal = clean(objective);
  if (!goal) throw new Error('objective is required');
  const type = classifyObjective(goal);
  const steps = [];
  const clientArgs = prospectId ? { prospectId } : businessName ? { businessName } : {};

  if (type === 'CLIENT_REVENUE') {
    if (Object.keys(clientArgs).length) {
      steps.push(makeStep('client.intelligence', clientArgs, [], 'Establish client context and qualification.'));
      steps.push(makeStep('client.whatsapp_presentation', { ...clientArgs, maxSamples: 3 }, [steps[0].id], 'Prepare a matched presentation without sending it.'));
      steps.push(makeStep('revenue.intelligence', { days: 30 }, [steps[1].id], 'Attach current funnel context.'));
    } else {
      steps.push(makeStep('revenue.intelligence', { days: 30 }, [], 'Measure commercial context before client selection.'));
    }
  } else if (type === 'REVENUE_GROWTH') {
    steps.push(makeStep('revenue.intelligence', { days: 30 }, [], 'Measure the funnel first.'));
    steps.push(makeStep('growth.opportunity_radar', { limit: 50 }, [steps[0].id], 'Identify opportunities from current prospect evidence.'));
    steps.push(makeStep('growth.follow_ups', { limit: 50, minDays: 3, includeDrafts: true }, [steps[1].id], 'Prioritize follow-up work after opportunity discovery.'));
  } else if (type === 'BUSINESS_ANALYSIS') {
    steps.push(makeStep('revenue.intelligence', { days: 30 }, [], 'Measure revenue and funnel signals.'));
    if (Object.keys(clientArgs).length) steps.push(makeStep('bi.analyst_brief', clientArgs, [steps[0].id], 'Turn client and BI signals into an executive brief.'));
  } else if (type === 'WEBSITE_DELIVERY') {
    steps.push(makeStep('website.generate', {
      prospectName: businessName || 'Client Project',
      businessName,
      websiteGoal: goal,
      description: goal,
    }, [], 'Generate a local speculative website sample; do not publish or deploy.'));
  } else if (type === 'CREATIVE_DELIVERY') {
    steps.push(makeStep('creative.create', {
      name: businessName || 'Creative Project',
      businessName,
      description: goal,
      goal,
      type: any(lower(goal), ['video', 'motion']) ? 'video' : any(lower(goal), ['3d', 'three-dimensional']) ? '3d' : any(lower(goal), ['brand', 'logo', 'identity']) ? 'brand' : 'graphic',
    }, [], 'Create and validate a structured creative brief; rendering remains a separate gated action.'));
  } else {
    if (Object.keys(clientArgs).length) steps.push(makeStep('client.intelligence', clientArgs, [], 'Ground the objective in client intelligence.'));
    steps.push(makeStep('supervisor.capabilities', { goal, requestedService: goal }, steps.length ? [steps[0].id] : [], 'Discover registered capabilities before acting.'));
    steps.push(makeStep('revenue.intelligence', { days: 30 }, [steps[steps.length - 1].id], 'Align priorities with commercial evidence.'));
  }

  const limited = steps.slice(0, Math.max(1, Math.min(Number(maxSteps) || 8, 12)));
  return {
    ok: true,
    planner: 'OBJECTIVE_DRIVEN_ORCHESTRATOR',
    version: 2,
    planId: `plan_${nanoid(10)}`,
    objective: goal,
    objectiveType: type,
    steps: limited,
    capabilityComposition: [...new Set(limited.map((step) => step.capability))],
    agentAssignments: limited.map(({ id, tool, capability, agentId }) => ({ id, tool, capability, agentId })),
    executionPolicy: {
      bounded: true,
      denyByDefault: true,
      externalSendForbidden: true,
      deploymentForbidden: true,
      paymentForbidden: true,
      approvalBoundariesPreserved: true,
    },
    selection: {
      existingCapabilities: selectCapabilities({ goal, requestedService: goal }),
      reason: 'Use registered specialists and dependency-aware execution; no external side effects are authorized by this plan.',
    },
  };
}

export function validateObjectivePlan(plan) {
  if (!plan?.steps?.length) return { ok: false, reason: 'empty plan' };
  const graph = validateTaskGraph(plan.steps);
  if (!graph.ok) return graph;
  for (const step of plan.steps) {
    if (step.tool !== 'supervisor.capabilities' && !defs[step.tool]) {
      return { ok: false, reason: `unsupported objective tool: ${step.tool}` };
    }
  }
  return { ok: true, stepCount: graph.taskCount };
}

async function persistTaskCheckpoint(taskId, checkpoint) {
  if (!taskId) return;
  const { tasks } = await import('../database/index.js');
  const row = tasks.get(taskId);
  if (!row) throw new Error(`Cannot persist objective checkpoint: task ${taskId} does not exist`);
  let metadata = {};
  try { metadata = row.metadata_json ? JSON.parse(row.metadata_json) : {}; } catch { metadata = {}; }
  tasks.update(taskId, { metadata: { ...metadata, objectiveExecution: checkpoint } });
}

async function loadTaskCheckpoint(taskId) {
  const { tasks } = await import('../database/index.js');
  const row = tasks.get(taskId);
  if (!row) throw new Error(`Cannot resume objective: task ${taskId} does not exist`);
  try { return JSON.parse(row.metadata_json || '{}').objectiveExecution || null; } catch { return null; }
}

export async function runObjective(input = {}, options = {}) {
  let resumeFrom = input.resumeFrom || null;
  let plan = input.plan || resumeFrom?.plan || null;
  if (!plan && input.resume === true && input.taskId) {
    resumeFrom = await loadTaskCheckpoint(input.taskId);
    plan = resumeFrom?.plan || null;
    if (!plan) throw new Error(`No resumable objective plan found for task ${input.taskId}`);
  }
  if (!plan) {
    plan = planObjective({
      objective: input.objective || input.goal || input.body,
      prospectId: input.prospectId,
      businessName: input.businessName,
      maxSteps: input.maxSteps,
    });
  }
  const validation = validateObjectivePlan(plan);
  if (!validation.ok) throw new Error(validation.reason);

  const registry = options.registry || defaultRegistry;
  const executionPlan = {
    ...plan,
    steps: plan.steps.map((step) => ({
      ...step,
      agentId: step.tool === 'supervisor.capabilities'
        ? 'supervisor'
        : registry.resolve({ capability: defs[step.tool].capability, tool: step.tool }),
    })),
  };
  const unassigned = executionPlan.steps.find((step) => step.tool !== 'supervisor.capabilities' && !step.agentId);
  if (unassigned) throw new Error(`No authorized specialist registered for ${unassigned.tool}`);
  const effectivePlan = {
    ...plan,
    steps: executionPlan.steps,
    agentAssignments: executionPlan.steps.map(({ id, tool, capability, agentId }) => ({ id, tool, capability, agentId })),
  };
  const agentConcurrency = Object.fromEntries(registry.list().map((agent) => [agent.id, agent.maxConcurrent]));
  const checkpoint = async (snapshot) => {
    await persistTaskCheckpoint(input.taskId, { planId: plan.planId, plan: effectivePlan, ...snapshot });
    if (typeof options.onCheckpoint === 'function') await options.onCheckpoint(snapshot);
  };

  const graph = await runTaskGraph({
    tasks: executionPlan.steps,
    concurrency: options.maxConcurrency ?? 3,
    maxRetries: options.maxRetries ?? 0,
    agentConcurrency,
    resumeFrom,
    approvedTaskIds: input.approvedStepIds || [],
    signal: options.signal,
    onEvent: options.onEvent,
    onCheckpoint: checkpoint,
    execute: async (step, context) => {
      if (step.tool === 'supervisor.capabilities') {
        return {
          ok: true,
          capabilities: Object.values(CAPABILITIES),
          specialists: registry.list(),
          selected: selectCapabilities({ goal: plan.objective, requestedService: plan.objective }),
        };
      }
      const definition = defs[step.tool];
      const agentId = registry.resolve({ capability: definition.capability, tool: step.tool });
      if (!agentId) throw new Error(`No authorized specialist registered for ${step.tool}`);
      const args = { ...(step.args || {}) };
      if (step.tool === 'client.whatsapp_presentation' && !args.prospectId) {
        const prior = Object.values(context.dependencies || {}).find((value) => value?.client?.id);
        if (prior?.client?.id) args.prospectId = prior.client.id;
      }
      const result = await registry.execute(agentId, step.tool, args, {
        objective: plan.objective,
        planId: plan.planId,
        dependencies: context.dependencies,
        attempt: context.attempt,
        signal: context.signal,
        approved: (input.approvedStepIds || []).includes(step.id),
      });
      return { ...result, agentId };
    },
  });

  const results = graph.tasks.map((task) => ({
    stepId: task.id,
    tool: effectivePlan.steps.find((step) => step.id === task.id)?.tool,
    status: task.status,
    result: task.result,
    error: task.error,
    attempts: task.attempts,
    agentId: task.agentId || task.result?.agentId || null,
    externalSideEffect: task.result?.externalSideEffect === true,
    requiresHumanApproval: task.result?.requiresHumanApproval === true,
  }));
  const requiresHumanApproval = graph.counts.awaiting_approval > 0 || results.some((result) => result.requiresHumanApproval);
  const status = requiresHumanApproval ? 'AWAITING_APPROVAL'
    : graph.counts.failed ? 'FAILED'
      : graph.counts.cancelled ? 'CANCELLED'
        : graph.counts.blocked ? (graph.counts.success ? 'PARTIALLY_COMPLETED' : 'BLOCKED')
          : 'COMPLETED';

  return {
    ok: graph.ok && !requiresHumanApproval,
    journeyId: `objective_${nanoid(12)}`,
    objective: plan.objective,
    objectiveType: plan.objectiveType,
    plan: effectivePlan,
    validation,
    status,
    results,
    completedSteps: graph.counts.success,
    blockedSteps: graph.counts.blocked,
    failedSteps: graph.counts.failed,
    cancelledSteps: graph.counts.cancelled,
    awaitingApprovalSteps: graph.counts.awaiting_approval,
    externalSideEffect: results.some((result) => result.externalSideEffect),
    requiresHumanApproval,
    execution: {
      concurrency: graph.concurrency,
      counts: graph.counts,
      startedAt: graph.startedAt,
      finishedAt: graph.finishedAt,
    },
    specialists: registry.list(),
    nextAction: status === 'AWAITING_APPROVAL' ? 'Human approval is required before the gated action can proceed.'
      : status === 'FAILED' ? 'Inspect the failed specialist result, repair the cause, and resume from the last checkpoint.'
        : status === 'BLOCKED' || status === 'PARTIALLY_COMPLETED' ? 'Resolve the failed dependency and resume the remaining task graph.'
          : status === 'CANCELLED' ? 'Execution was cancelled; resume from the last durable checkpoint when authorized.'
            : 'Objective graph completed; inspect the specialist evidence before selecting the next objective.',
  };
}

export { defs as OBJECTIVE_STEP_DEFS, defaultRegistry as DEFAULT_AGENT_REGISTRY };
