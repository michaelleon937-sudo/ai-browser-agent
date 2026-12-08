// Normalize the supervisor tool payload without broadening its approval scope.
export function buildSupervisorObjectiveInput({ args = {}, context = {} } = {}) {
  const objective = typeof args.objective === 'string' ? args.objective.trim() : '';
  if (!objective) throw new Error('supervisor objective is required');
  if (!context.taskId) throw new Error('supervisor objective execution requires a durable task context');
  const resume = args.resume === true;
  if (!resume && !Array.isArray(args.plan?.steps)) {
    throw new Error('supervisor objective requires plan.steps unless resuming a saved task');
  }
  if (resume && !context.taskId) {
    throw new Error('supervisor objective resume requires the original task context');
  }
  if (args.approvedStepIds !== undefined && !Array.isArray(args.approvedStepIds)) {
    throw new Error('approvedStepIds must be an array of explicitly approved step IDs');
  }
  const approvedStepIds = [...new Set((args.approvedStepIds || []).map((id) => String(id).trim()))];
  if (approvedStepIds.length > 12) throw new Error('approvedStepIds exceeds the bounded objective step limit');
  if (approvedStepIds.some((id) => !/^[A-Za-z0-9_-]{1,64}$/.test(id))) {
    throw new Error('approvedStepIds contains an invalid step ID');
  }
  if (!resume && approvedStepIds.length) {
    throw new Error('approvedStepIds may only be supplied when resuming after explicit human approval');
  }
  if (resume && args.plan !== undefined) {
    throw new Error('resume must not include a new plan; use the saved task checkpoint');
  }
  return {
    objective,
    proposedSteps: resume ? null : args.plan.steps,
    approvedStepIds,
    taskId: context.taskId || null,
    resume,
    maxSteps: args.maxSteps,
  };
}
