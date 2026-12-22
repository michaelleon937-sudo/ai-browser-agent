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
import { planObjective, validateObjectivePlan, runObjective, DEFAULT_AGENT_REGISTRY } from '../../orchestration/objective-engine.js';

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
      return { ok: true, objectiveDriven: true, plan, validation, specialists: DEFAULT_AGENT_REGISTRY.list() };
    }
    const classification = args.classification
      ? { classification: args.classification, extracted: args.extracted || {} }
      : classifyInboundMessage({ subject: args.subject || '', body: args.body || args.goal || '' });
    const plan = createExecutionPlan({
      classification,
      extracted: classification.extracted,
      goal: args.goal || args.body,
    });
    return { ok: true, plan, capabilities: plan.capabilities };
  },
  async 'supervisor.execute_objective'(args = {}) {
    if (args.approved !== true) throw new Error('supervisor.execute_objective requires explicit approval (approved=true)');
    const result = await runObjective({
      objective: args.objective || args.goal || args.body,
      plan: args.plan,
      taskId: args.taskId,
      resume: args.resume === true,
      approvedStepIds: args.approvedStepIds || [],
      prospectId: args.prospectId,
      businessName: args.businessName,
      maxSteps: args.maxSteps,
    }, {
      maxConcurrency: args.maxConcurrency,
      maxRetries: args.maxRetries,
    });
    return result;
  },
  async 'supervisor.run_journey'(args = {}) {
    // Never auto-approve external send from control unless explicit approved=true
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
        approved: Boolean(args.approved),
      },
      { maxRepairAttempts: args.maxRepairAttempts },
    );
    return { ok: result.ok, ...result, externalSideEffect: false };
  },
  async 'supervisor.capabilities'(args = {}) {
    return {
      ok: true,
      capabilities: Object.values(CAPABILITIES),
      selected: selectCapabilities({
        classification: args.classification,
        requestedService: args.requestedService,
        goal: args.goal,
      }),
      specialists: DEFAULT_AGENT_REGISTRY.list(),
      agentCount: DEFAULT_AGENT_REGISTRY.list().length,
      lifecycleStates: Object.values(LIFECYCLE_STATES),
      commandCenter: commandCenterQuestions(),
    };
  },
};
