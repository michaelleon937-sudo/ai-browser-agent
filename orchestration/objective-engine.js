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
import { createSpecialistFactory } from './specialist-factory.js';
import { runTaskGraph, validateTaskGraph } from './task-graph.js';
import { inspectRepository, readFile, createRepairBranch, modifyFile, runTests, getTestResults, createPullRequest } from '../control/tools/github.js';
import { listWorkspaceFiles, readWorkspaceFile, writeWorkspaceFile, searchWorkspaceFiles, runWorkspaceCheck } from '../agent/workspace/index.js';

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
  'github.inspect_repository': { capability: 'software_engineering', run: inspectRepository },
  'github.read_file': { capability: 'software_engineering', run: readFile },
  'github.create_repair_branch': { capability: 'software_engineering', requiresApproval: true, run: (args, context) => createRepairBranch({ ...args, approved: context.approved === true }) },
  'github.modify_file': { capability: 'software_engineering', requiresApproval: true, run: (args, context) => modifyFile({ ...args, approved: context.approved === true }) },
  'github.run_tests': { capability: 'software_engineering', requiresApproval: true, run: (args, context) => runTests({ ...args, approved: context.approved === true }) },
  'github.get_test_results': { capability: 'software_engineering', run: getTestResults },
  'github.create_pull_request': { capability: 'software_engineering', requiresApproval: true, run: (args, context) => createPullRequest({ ...args, approved: context.approved === true }) },
  'workspace.list_files': { capability: 'software_engineering', run: listWorkspaceFiles },
  'workspace.read_file': { capability: 'software_engineering', run: readWorkspaceFile },
  'workspace.search_files': { capability: 'software_engineering', run: searchWorkspaceFiles },
  'workspace.write_file': { capability: 'software_engineering', requiresApproval: true, run: (args, context) => {
    if (context.approved !== true) { const err = new Error('workspace.write_file requires explicit approval'); err.status = 403; err.code = 'APPROVAL_REQUIRED'; throw err; }
    return writeWorkspaceFile(args);
  } },
  'workspace.run_check': { capability: 'software_engineering', requiresApproval: true, run: async (args, context) => {
    if (context.approved !== true) { const err = new Error('workspace.run_check requires explicit approval'); err.status = 403; err.code = 'APPROVAL_REQUIRED'; throw err; }
    return { ...(await runWorkspaceCheck(args)), approvalRequired: true };
  } },
  'quality.verify': {
    capability: 'qa',
    run: (args, context) => verifyObjectiveDependencies({
      expectedSteps: args.expectedSteps || [],
      dependencies: context.dependencies || {},
    }),
  },
};

function createDefaultAgentRegistry() {
  const grouped = new Map();
  for (const [tool, definition] of Object.entries(defs)) {
    const capability = definition.capability;
    if (!grouped.has(capability)) grouped.set(capability, { handlers: {}, requiresApprovalFor: [] });
    const group = grouped.get(capability);
    group.handlers[tool] = (args, context) => definition.run(args, context);
    if (definition.requiresApproval) group.requiresApprovalFor.push(tool);
  }
  return createAgentRegistry([...grouped].map(([capability, group]) => ({
    id: `specialist_${capability}`,
    name: capability.replaceAll('_', ' '),
    description: `Bounded specialist for ${capability.replaceAll('_', ' ')} operations`,
    capabilities: [capability],
    allowedTools: Object.keys(group.handlers),
    handlers: group.handlers,
    requiresApprovalFor: group.requiresApprovalFor,
    maxConcurrent: 1,
  })));
}

const defaultRegistry = createDefaultAgentRegistry();

const DEPENDENCY_ARGUMENT_SOURCES = {
  'github.modify_file': { branch: ['github.create_repair_branch'] },
  'github.run_tests': { ref: ['github.create_repair_branch', 'github.modify_file'] },
  'github.get_test_results': {
    ref: ['github.run_tests'], after: ['github.run_tests'],
    headSha: ['github.run_tests'], runId: ['github.run_tests'],
  },
  'github.create_pull_request': {
    branch: ['github.create_repair_branch', 'github.modify_file', 'github.run_tests', 'github.get_test_results'],
  },
};

const toolGuidance = {
  'github.inspect_repository': { optionalArgs: ['owner', 'repo', 'ref'], description: 'Read-only repository metadata and workflow discovery.' },
  'github.read_file': { requiredArgs: ['path'], optionalArgs: ['ref'], description: 'Read a repository file without changing it.' },
  'github.create_repair_branch': { requiredArgs: ['branch'], example: { branch: 'repair/fix-description' }, constraints: ['Use a deterministic repair/<slug> branch name.', 'The branch is based on the repository default branch.', 'Never target the default branch.'] },
  'github.modify_file': { requiredArgs: ['path', 'content', 'message'], dependencyArgs: ['branch'], constraints: ['branch may be derived from a direct github.create_repair_branch dependency.', 'branch must be repair/<slug>.', 'force writes are forbidden.', 'identical content is treated as a no-op.'] },
  'github.run_tests': { dependencyArgs: ['ref'], constraints: ['ref must be supplied or derived from a direct github.create_repair_branch/github.modify_file dependency.', 'CI dispatch is approval-gated.', 'A matching in-progress run for the exact head SHA is reused.'] },
  'github.get_test_results': { dependencyArgs: ['ref', 'after', 'headSha', 'runId'], optionalArgs: ['ref', 'after', 'headSha', 'runId', 'waitForCompletionMs', 'requireSuccess'], constraints: ['Derive ref, after, headSha and runId from a direct github.run_tests dependency when available.', 'Bind polling to the exact headSha and runId returned by github.run_tests.', 'waitForCompletionMs is capped at 180000.', 'Set requireSuccess=true before QA.'] },
  'github.create_pull_request': { requiredArgs: ['title', 'body'], dependencyArgs: ['branch'], constraints: ['branch may be derived from a direct github.create_repair_branch/github.modify_file/github.run_tests/github.get_test_results dependency.', 'Creates or reuses a draft PR only.', 'Never merge.'] },
  'workspace.list_files': { optionalArgs: ['path', 'maxDepth', 'maxResults'], description: 'List files in the current tenant workspace; secrets, .git and dependency folders are excluded.' },
  'workspace.read_file': { requiredArgs: ['path'], description: 'Read a regular, non-sensitive file from the tenant workspace; paths must be relative.' },
  'workspace.search_files': { requiredArgs: ['query'], optionalArgs: ['path', 'maxResults'], description: 'Search safe text files in the tenant workspace without exposing absolute paths.' },
  'workspace.write_file': { requiredArgs: ['path', 'content'], constraints: ['Explicit approval is mandatory.', 'Writes are tenant-scoped, atomic, size-limited, and reject traversal, symlinks and secret paths.'] },
  'workspace.run_check': { requiredArgs: ['check'], optionalArgs: ['file'], constraints: ['Explicit approval is mandatory.', 'Allowed checks: syntax, git-diff, unit, integration, full, lint, typecheck, build.', 'No arbitrary shell or command strings are accepted.', 'Code-executing checks require a preloaded Docker image with network=none, read-only root filesystem, dropped capabilities and no-new-privileges; otherwise the result is BLOCKED.', 'Use GitHub Actions for repository CI when Docker sandbox mode is unavailable.'] },
};

export function listDefaultSpecialists() {
  return defaultRegistry.list().map((specialist) => ({
    ...specialist,
    toolGuidance: Object.fromEntries(specialist.allowedTools.map((tool) => [tool, toolGuidance[tool] || {}])),
  }));
}

export function classifyObjective(objective = '') {
  const goal = lower(objective);
  if (any(goal, ['software engineering', 'source code', 'codebase', 'repository', 'repo', 'pull request', 'bug fix', 'fix a bug', 'refactor', 'github', 'implement code'])) return 'SOFTWARE_ENGINEERING';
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

export function verifyObjectiveDependencies({ expectedSteps = [], dependencies = {} } = {}) {
  const issues = [];
  const evidence = [];
  for (const expected of expectedSteps) {
    const id = String(expected?.id || '');
    const tool = String(expected?.tool || 'unknown');
    const result = dependencies?.[id];
    const problems = [];
    if (!id || result === undefined || result === null) {
      problems.push('missing dependency result');
    } else if (typeof result !== 'object' || Array.isArray(result)) {
      problems.push('result is not a non-empty structured artifact');
    } else {
      const metadataKeys = new Set([
        'agentId', 'ok', 'status', 'stepId', 'tool', 'attempt',
        'error', 'reason', 'requiresHumanApproval', 'externalSideEffect',
      ]);
      const artifactKeys = Object.keys(result).filter((key) => !metadataKeys.has(key));
      if (artifactKeys.length === 0) problems.push('result is not a non-empty structured artifact');
      if (result.ok === false) problems.push(result.error || 'executor reported ok=false');
      if (result.validation?.passed === false) problems.push('artifact validation failed');
      if (tool === 'website.generate') {
        if (!result.previewPath || result.status !== 'SPECULATIVE_SAMPLE') problems.push('website sample lacks a valid local preview artifact');
      }
      if (tool === 'creative.create') {
        if (!result.project || result.validation?.passed !== true) problems.push('creative project did not pass validation');
        if (result.rendered !== false || result.published !== false) problems.push('creative QA detected an unauthorized render or publish side effect');
      }
      if (tool === 'github.get_test_results') {
        const run = result.run || result.latest;
        if (!run || run.status !== 'completed' || run.conclusion !== 'success') problems.push('GitHub Actions verification must complete successfully before QA can pass');
      }
      if (tool === 'github.create_pull_request') {
        if (result.draft !== true) problems.push('GitHub pull request must remain draft');
        if (result.merged === true) problems.push('GitHub pull request must not be merged');
      }
      if (tool === 'workspace.write_file') {
        if (result.ok !== true || !result.path || !/^[a-f0-9]{64}$/i.test(String(result.sha256 || ''))) problems.push('workspace write must return a tenant-scoped SHA-256 file record');
        if (result.approvalRequired !== true) problems.push('workspace write must be approval-gated');
      }
      if (tool === 'workspace.run_check') {
        if (result.ok !== true || result.status !== 'PASSED') problems.push('workspace verification check must pass');
        if (result.approvalRequired !== true) problems.push('workspace check must be approval-gated');
        if (['unit', 'integration', 'full', 'lint', 'typecheck', 'build'].includes(String(result.check || ''))) {
          const execution = result.execution || {};
          if (execution.sandbox !== 'docker' || execution.network !== 'none' || execution.rootFilesystem !== 'read-only' || execution.capabilities !== 'dropped' || execution.noNewPrivileges !== true || execution.shell !== false) {
            problems.push('code-executing workspace checks must prove the no-network, read-only, least-privilege Docker sandbox');
          }
        }
      }
    }
    evidence.push({ stepId: id, tool, passed: problems.length === 0, problems });
    if (problems.length) issues.push({ stepId: id, tool, problems });
  }
  return {
    ok: issues.length === 0 && expectedSteps.length > 0,
    passed: issues.length === 0 && expectedSteps.length > 0,
    verifiedStepCount: evidence.filter((item) => item.passed).length,
    expectedStepCount: expectedSteps.length,
    evidence,
    issues: expectedSteps.length ? issues : [{ stepId: null, tool: 'quality.verify', problems: ['QA cannot pass an empty objective'] }],
  };
}

function withQualityGate(plan) {
  const workSteps = (plan.steps || []).filter((step) => step.tool !== 'quality.verify');
  const existing = (plan.steps || []).find((step) => step.tool === 'quality.verify');
  const gate = {
    id: existing?.id || `step_${nanoid(8)}`,
    tool: 'quality.verify',
    args: { expectedSteps: workSteps.map(({ id, tool }) => ({ id, tool })) },
    dependsOn: workSteps.map(({ id }) => id),
    capability: 'qa',
    agentId: defaultRegistry.resolve({ capability: 'qa', tool: 'quality.verify' }),
    reason: ['Independent final verification of every objective artifact before completion.'],
  };
  return { ...plan, steps: [...workSteps, gate] };
}

export function planObjective({ objective, prospectId, businessName, maxSteps = 8 } = {}) {
  const goal = clean(objective);
  if (!goal) throw new Error('objective is required');
  const type = classifyObjective(goal);
  const steps = [];
  const clientArgs = prospectId ? { prospectId } : businessName ? { businessName } : {};

  if (type === 'SOFTWARE_ENGINEERING') {
    throw new Error('Software engineering objectives require a planning-capable AI provider or an explicit validated plan; repository changes will not be inferred from an unstructured request.');
  } else if (type === 'CLIENT_REVENUE') {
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

  const stepLimit = Math.max(2, Math.min(Number(maxSteps) || 8, 12));
  const workSteps = steps.slice(0, stepLimit - 1);
  const limited = withQualityGate({ steps: workSteps }).steps;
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

export function listObjectivePlanningTools() {
  return Object.entries(defs)
    .filter(([tool]) => tool !== 'quality.verify')
    .map(([tool, definition]) => ({
      tool,
      capability: definition.capability,
      requiresApproval: definition.requiresApproval === true,
      argumentGuidance: toolGuidance[tool] || {},
    }));
}

export function buildObjectivePlanFromProposal({ objective, proposedSteps, maxSteps = 8, registry = defaultRegistry, specialistFactory = null } = {}) {
  const goal = clean(objective);
  if (!goal) throw new Error('objective is required');
  if (!Array.isArray(proposedSteps) || proposedSteps.length === 0) throw new Error('model planner returned an empty step list');
  const limit = Math.max(2, Math.min(Number(maxSteps) || 8, 12));
  if (proposedSteps.length > limit - 1) throw new Error(`model planner exceeded the ${limit - 1}-step work budget`);
  const seen = new Set();
  const dynamicSpecialists = [];
  const proposedById = new Map(proposedSteps.map((candidate, index) => [
    clean(candidate?.id) || `model_step_${index + 1}`,
    candidate,
  ]));
  const steps = proposedSteps.map((candidate, index) => {
    const tool = clean(candidate?.tool);
    if (!tool || !defs[tool] || tool === 'quality.verify') throw new Error(`model planner selected an unsupported tool: ${tool || '(empty)'}`);
    const id = clean(candidate?.id) || `model_step_${index + 1}`;
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error(`model planner returned an invalid step id: ${id}`);
    if (seen.has(id)) throw new Error(`model planner returned duplicate step id: ${id}`);
    seen.add(id);
    const args = candidate?.args ?? {};
    if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error(`model planner returned invalid args for ${id}`);
    const dependsOn = candidate?.dependsOn ?? [];
    if (!Array.isArray(dependsOn) || dependsOn.some((value) => typeof value !== 'string')) {
      throw new Error(`model planner returned invalid dependencies for ${id}`);
    }
    const dependencyTools = dependsOn.map((dependencyId) => clean(proposedById.get(dependencyId)?.tool)).filter(Boolean);
    const hasArgument = (name) => Object.prototype.hasOwnProperty.call(args, name)
      && args[name] !== null
      && args[name] !== undefined
      && !(typeof args[name] === 'string' && !args[name].trim());
    const canDeriveArgument = (name) => (DEPENDENCY_ARGUMENT_SOURCES[tool]?.[name] || [])
      .some((sourceTool) => dependencyTools.includes(sourceTool));
    const missingArgs = [
      ...(toolGuidance[tool]?.requiredArgs || []).filter((name) => !hasArgument(name)),
      ...(toolGuidance[tool]?.dependencyArgs || []).filter((name) => !hasArgument(name) && !canDeriveArgument(name)),
    ];
    if (missingArgs.length) throw new Error(`model planner omitted required args for ${tool}: ${[...new Set(missingArgs)].join(', ')}`);
    const capability = defs[tool].capability;
    let agentId = registry.resolve({ capability, tool });
    if (!agentId && specialistFactory) {
      const specialist = specialistFactory.spawn({
        capability,
        tools: [tool],
        description: 'Ephemeral specialist composed from trusted handlers for ' + tool,
      });
      agentId = specialist.id;
      dynamicSpecialists.push(agentId);
    }
    if (!agentId) throw new Error(`no registered specialist is authorized for ${tool}`);
    const reason = typeof candidate?.reason === 'string' ? [candidate.reason] : Array.isArray(candidate?.reason) ? candidate.reason.map(String) : [];
    return { id, tool, args, dependsOn: [...new Set(dependsOn)], capability, agentId, reason };
  });
  const plan = withQualityGate({
    ok: true,
    planner: 'MODEL_DECOMPOSED_ORCHESTRATOR',
    version: 3,
    planId: `plan_${nanoid(10)}`,
    objective: goal,
    objectiveType: classifyObjective(goal),
    steps,
    dynamicSpecialists,
    capabilityComposition: [...new Set(steps.map((step) => step.capability))],
    agentAssignments: steps.map(({ id, tool, capability, agentId }) => ({ id, tool, capability, agentId })),
    executionPolicy: {
      bounded: true, denyByDefault: true, externalSendForbidden: true,
      deploymentForbidden: true, paymentForbidden: true, approvalBoundariesPreserved: true,
      dynamicSpecialistPolicy: 'trusted-tool-composition-only',
    },
    selection: {
      existingCapabilities: selectCapabilities({ goal, requestedService: goal }),
      reason: 'Model-decomposed task graph constrained to registered local specialists and validated dependencies.',
    },
  });
  const validation = validateObjectivePlan(plan);
  if (!validation.ok) throw new Error(`model planner returned an invalid dependency graph: ${validation.reason}`);
  return plan;
}

function ensurePlanSpecialists(plan, { registry, specialistFactory } = {}) {
  const steps = (plan.steps || []).map((step) => ({ ...step }));
  const dynamicSpecialists = new Set(plan.dynamicSpecialists || []);
  for (const step of steps) {
    if (step.tool === 'quality.verify' || step.tool === 'supervisor.capabilities') continue;
    const definition = defs[step.tool];
    if (!definition) continue;
    let agentId = registry.resolve({ capability: definition.capability, tool: step.tool });
    if (!agentId) {
      if (!specialistFactory) throw new Error('No trusted specialist or factory is available for ' + step.tool);
      const requestedId = typeof step.agentId === 'string' &&
        /^[a-z][a-z0-9_-]{1,63}$/.test(step.agentId) &&
        !registry.get(step.agentId) ? step.agentId : undefined;
      const specialist = specialistFactory.spawn({
        id: requestedId,
        capability: definition.capability,
        tools: [step.tool],
        description: 'Ephemeral specialist composed from trusted handlers for ' + step.tool,
      });
      agentId = specialist.id;
      dynamicSpecialists.add(agentId);
    }
    step.agentId = agentId;
  }
  return {
    ...plan,
    steps,
    dynamicSpecialists: [...dynamicSpecialists],
    agentAssignments: steps
      .filter((step) => step.tool !== 'quality.verify')
      .map(({ id, tool, capability, agentId }) => ({ id, tool, capability, agentId })),
  };
}

async function runObjectiveInternal(input = {}, options = {}) {
  const registry = options.registry || defaultRegistry;
  const specialistFactory = options.specialistFactory || null;
  let resumeFrom = input.resumeFrom || null;
  let plan = input.plan || resumeFrom?.plan || null;
  let memoryStore = options.memoryStore || null;
  let memoryLoadError = null;
  if (!memoryStore && !options.disableMemory && process.env.NODE_ENV !== 'test') {
    try {
      const database = await import('../database/index.js');
      memoryStore = database.agentMemory;
    } catch (error) {
      memoryLoadError = String(error?.message || error).slice(0, 240);
    }
  }
  const memoryObjective = input.objective || input.goal || input.body || plan?.objective || '';
  let recalledMemory = [];
  let memoryRecallError = null;
  if (typeof memoryStore?.recallEpisodes === 'function') {
    try {
      recalledMemory = memoryStore.recallEpisodes({ objective: memoryObjective, objectiveType: classifyObjective(memoryObjective), limit: 5 });
    } catch (error) {
      memoryRecallError = String(error?.message || error).slice(0, 240);
    }
  }
  if (!plan && input.resume === true && input.taskId) {
    resumeFrom = await loadTaskCheckpoint(input.taskId);
    plan = resumeFrom?.plan || null;
    if (!plan) throw new Error(`No resumable objective plan found for task ${input.taskId}`);
  }
  if (!plan) {
    const objective = input.objective || input.goal || input.body;
    const maxSteps = input.maxSteps || 8;
    const availableSteps = listObjectivePlanningTools();
    if (typeof options.planGenerator === 'function') {
      const proposal = await options.planGenerator({ objective, availableSteps, maxSteps, memory: recalledMemory });
      plan = buildObjectivePlanFromProposal({ objective, proposedSteps: proposal?.steps, maxSteps, registry, specialistFactory });
    } else {
      const { getProvider } = await import('../agent/ai/index.js');
      const provider = getProvider();
      if (typeof provider.planObjective === 'function') {
        const proposal = await provider.planObjective({ objective, availableSteps, maxSteps, memory: recalledMemory });
        plan = buildObjectivePlanFromProposal({ objective, proposedSteps: proposal?.steps, maxSteps, registry, specialistFactory });
      } else {
        plan = planObjective({ objective, prospectId: input.prospectId, businessName: input.businessName, maxSteps });
      }
    }
  }
  plan = ensurePlanSpecialists(plan, { registry, specialistFactory });
  plan = withQualityGate(plan);
  const validation = validateObjectivePlan(plan);
  if (!validation.ok) throw new Error(validation.reason);

  const registryForStep = (step) => {
    if (step.tool === 'supervisor.capabilities' || registry.resolve({ capability: defs[step.tool].capability, tool: step.tool })) return registry;
    if (step.tool === 'quality.verify') return defaultRegistry;
    return registry;
  };
  const qaAgentId = defaultRegistry.resolve({ capability: 'qa', tool: 'quality.verify' });
  const registeredSpecialists = registry.list();
  const qaSpecialist = defaultRegistry.list().find((agent) => agent.id === qaAgentId);
  const executionSpecialists = registeredSpecialists.some((agent) => agent.id === qaAgentId)
    ? registeredSpecialists
    : [...registeredSpecialists, qaSpecialist].filter(Boolean);
  const executionPlan = {
    ...plan,
    steps: plan.steps.map((step) => ({
      ...step,
      agentId: step.tool === 'supervisor.capabilities'
        ? 'supervisor'
        : registryForStep(step).resolve({ capability: defs[step.tool].capability, tool: step.tool }),
    })),
  };
  const unassigned = executionPlan.steps.find((step) => step.tool !== 'supervisor.capabilities' && !step.agentId);
  if (unassigned) throw new Error(`No authorized specialist registered for ${unassigned.tool}`);
  const effectivePlan = {
    ...plan,
    steps: executionPlan.steps,
    agentAssignments: executionPlan.steps.map(({ id, tool, capability, agentId }) => ({ id, tool, capability, agentId })),
  };
  const agentConcurrency = Object.fromEntries(executionSpecialists.map((agent) => [agent.id, agent.maxConcurrent]));
  const checkpoint = async (snapshot) => {
    await persistTaskCheckpoint(input.taskId, { planId: plan.planId, plan: effectivePlan, ...snapshot });
    if (typeof options.onCheckpoint === 'function') await options.onCheckpoint(snapshot);
  };

  const graph = await runTaskGraph({
    tasks: executionPlan.steps,
    concurrency: options.maxConcurrency ?? 3,
    maxRetries: options.maxRetries ?? 1,
    retryBaseDelayMs: options.retryBaseDelayMs ?? 250,
    retryMaxDelayMs: options.retryMaxDelayMs ?? 5000,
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
          specialists: executionSpecialists,
          selected: selectCapabilities({ goal: plan.objective, requestedService: plan.objective }),
        };
      }
      const definition = defs[step.tool];
      const stepRegistry = registryForStep(step);
      const agentId = stepRegistry.resolve({ capability: definition.capability, tool: step.tool });
      if (!agentId) throw new Error(`No authorized specialist registered for ${step.tool}`);
      const args = { ...(step.args || {}) };
      const dependencyResults = Object.values(context.dependencies || {});
      if (['github.modify_file', 'github.run_tests', 'github.create_pull_request'].includes(step.tool)) {
        const branchSource = dependencyResults.find((value) => value?.branch)
          || dependencyResults.find((value) => value?.ref)
          || dependencyResults.find((value) => value?.run?.headBranch);
        const derivedBranch = branchSource?.branch || branchSource?.ref || branchSource?.run?.headBranch;
        if (derivedBranch && !args.branch) args.branch = derivedBranch;
        if (step.tool === 'github.run_tests' && derivedBranch && !args.ref) args.ref = derivedBranch;
      }
      if (step.tool === 'github.get_test_results') {
        const dispatch = dependencyResults.find((value) => (value?.dispatched || value?.reused) && value?.workflow === 'verify.yml');
        if (dispatch) {
          args.ref ||= dispatch.ref;
          args.after ||= dispatch.dispatchedAt;
          args.headSha ||= dispatch.headSha;
          args.runId ||= dispatch.runId;
          args.waitForCompletionMs ||= 180000;
          args.requireSuccess = true;
        }
      }
      if (step.tool === 'client.whatsapp_presentation' && !args.prospectId) {
        const prior = Object.values(context.dependencies || {}).find((value) => value?.client?.id);
        if (prior?.client?.id) args.prospectId = prior.client.id;
      }
      const result = await stepRegistry.execute(agentId, step.tool, args, {
        objective: plan.objective,
        planId: plan.planId,
        tenantId: input.tenantId || options.tenantId || null,
        taskId: input.taskId || null,
        stepId: step.id,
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
  const qualityTask = results.find((result) => result.tool === 'quality.verify');
  const qualityGate = {
    status: requiresHumanApproval ? 'PENDING'
      : qualityTask?.status === 'success' && qualityTask.result?.passed === true ? 'PASSED'
        : qualityTask?.status === 'blocked' ? 'BLOCKED' : 'FAILED',
    verifiedStepCount: qualityTask?.result?.verifiedStepCount || 0,
    expectedStepCount: qualityTask?.result?.expectedStepCount || plan.steps.filter((step) => step.tool !== 'quality.verify').length,
    issues: qualityTask?.result?.issues || [],
  };
  const status = requiresHumanApproval ? 'AWAITING_APPROVAL'
    : graph.counts.failed ? 'FAILED'
      : qualityGate.status === 'BLOCKED' ? 'BLOCKED'
        : qualityGate.status !== 'PASSED' ? 'FAILED'
          : graph.counts.cancelled ? 'CANCELLED'
            : graph.counts.blocked ? (graph.counts.success ? 'PARTIALLY_COMPLETED' : 'BLOCKED')
              : 'COMPLETED';

  const memoryEpisodeId = input.memoryEpisodeId || `${input.taskId || 'objective'}:${plan.planId}`;
  let memoryPersistence = { enabled: Boolean(memoryStore), persisted: false, episodeId: memoryEpisodeId, recalledEpisodes: recalledMemory.length, ...(memoryLoadError ? { loadError: memoryLoadError } : {}), ...(memoryRecallError ? { recallError: memoryRecallError } : {}) };
  if (typeof memoryStore?.recordEpisode === 'function') {
    try {
      await memoryStore.recordEpisode({
        id: memoryEpisodeId,
        taskId: input.taskId || null,
        objective: plan.objective,
        objectiveType: plan.objectiveType,
        status,
        planner: plan.planner,
        toolSequence: results.filter((result) => result.tool && result.tool !== 'quality.verify').map((result) => `${result.tool}:${result.status}`),
        resultSummary: `Objective ${status.toLowerCase()}; ${graph.counts.success} successful graph steps; QA ${qualityGate.status}.`,
        qualityStatus: qualityGate.status,
        quality: qualityGate,
      });
      memoryPersistence.persisted = true;
    } catch (error) {
      memoryPersistence.error = String(error?.message || error).slice(0, 240);
    }
  }

  return {
    ok: status === 'COMPLETED' && graph.ok && qualityGate.status === 'PASSED' && !requiresHumanApproval,
    journeyId: `objective_${nanoid(12)}`,
    taskId: input.taskId || null,
    objective: plan.objective,
    objectiveType: plan.objectiveType,
    plan: effectivePlan,
    validation,
    status,
    qualityGate,
    memory: memoryPersistence,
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
    specialists: executionSpecialists,
    nextAction: status === 'AWAITING_APPROVAL' ? 'Human approval is required before the gated action can proceed.'
      : status === 'FAILED' ? 'Inspect the failed specialist result, repair the cause, and resume from the last checkpoint.'
        : status === 'BLOCKED' || status === 'PARTIALLY_COMPLETED' ? 'Resolve the failed dependency and resume the remaining task graph.'
          : status === 'CANCELLED' ? 'Execution was cancelled; resume from the last durable checkpoint when authorized.'
            : 'Objective graph completed; inspect the specialist evidence before selecting the next objective.',
  };
}

export { defs as OBJECTIVE_STEP_DEFS, defaultRegistry as DEFAULT_AGENT_REGISTRY };

export async function runObjective(input = {}, options = {}) {
  const registry = options.registry || defaultRegistry;
  const ownsFactory = !options.specialistFactory;
  const specialistFactory = options.specialistFactory || createSpecialistFactory({
    registry,
    toolCatalog: defaultRegistry.getToolCatalog(),
    protectedTools: ['quality.verify', 'supervisor.capabilities'],
  });
  try {
    return await runObjectiveInternal(input, { ...options, registry, specialistFactory });
  } finally {
    if (ownsFactory) specialistFactory.dispose();
  }
}

