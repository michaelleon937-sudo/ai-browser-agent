// Resolve every agent run to a tenant-scoped durable task record.
// Goal-only runs create a resumable task instead of sharing the old 'ad-hoc' sentinel.
export function resolveAgentTaskContext({ taskId, goal: providedGoal, runId, tasksStore, runsStore } = {}) {
  if (!tasksStore || typeof tasksStore.get !== 'function' || typeof tasksStore.create !== 'function') {
    throw new Error('agent task store is unavailable');
  }
  if (!runsStore || typeof runsStore.get !== 'function') {
    throw new Error('agent run store is unavailable');
  }

  const existingRun = runId ? runsStore.get(runId) : null;
  if (runId && !existingRun) throw new Error('agent run not found');

  let task = taskId ? tasksStore.get(taskId) : null;
  if (taskId && !task) throw new Error('agent task not found');
  if (!task && existingRun?.task_id) task = tasksStore.get(existingRun.task_id);
  if (existingRun && !task) throw new Error('agent run has no durable task context');
  if (task && existingRun?.task_id && existingRun.task_id !== task.id) {
    throw new Error('agent run does not belong to the supplied task');
  }

  const normalizedProvidedGoal = typeof providedGoal === 'string' ? providedGoal.trim() : '';
  if (task && normalizedProvidedGoal && normalizedProvidedGoal !== task.goal) {
    throw new Error('provided goal does not match the durable task goal');
  }
  const goal = task?.goal || normalizedProvidedGoal;
  if (typeof goal !== 'string' || !goal.trim()) {
    throw new Error('runAgent requires either a valid taskId or a non-empty goal');
  }

  if (!task) {
    task = tasksStore.create({
      name: 'Ad hoc agent run',
      goal,
      metadata: { source: 'ad_hoc', resumable: true },
    });
  }
  if (!task?.id) throw new Error('agent task store did not return a durable task ID');

  return { task, goal, existingRun };
}
