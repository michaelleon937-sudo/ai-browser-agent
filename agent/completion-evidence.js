// Completion evidence is intentionally independent of task_complete itself.
const NON_EVIDENCE_TOOLS = new Set(['task_complete', 'task_fail', 'request_human_approval']);

export function hasCompletionEvidence(historySteps) {
  if (!Array.isArray(historySteps)) return false;
  return historySteps.some((step) => {
    if (!step || step.status !== 'success' || NON_EVIDENCE_TOOLS.has(step.tool)) return false;
    const value = step.observation;
    if (value === null || value === undefined) return false;
    if (typeof value === 'string') return value.trim().length > 0;
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === 'object') return Object.keys(value).length > 0;
    return Boolean(value);
  });
}
