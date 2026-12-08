// Completion evidence is intentionally independent of task_complete itself.
const NON_EVIDENCE_TOOLS = new Set(['task_complete', 'task_fail', 'request_human_approval']);
const FAILED_RESULT_STATUSES = new Set(['FAILED', 'BLOCKED', 'CANCELLED', 'AWAITING_APPROVAL', 'PARTIALLY_COMPLETED']);

function hasMeaningfulValue(value) {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (typeof value === 'number' || typeof value === 'boolean') return true;
  if (Array.isArray(value)) return value.some(hasMeaningfulValue);
  if (typeof value === 'object') return Object.values(value).some(hasMeaningfulValue);
  return false;
}

function hasSuccessfulObservation(value) {
  if (!hasMeaningfulValue(value)) return false;
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    if (value.ok === false || value.success === false || value.blocked === true || value.deferred === true) return false;
    if (value.error || value.errorMessage) return false;
    if (FAILED_RESULT_STATUSES.has(String(value.status || '').toUpperCase())) return false;
    if (value.ok === true && Object.keys(value).every((key) => key === 'ok')) return false;
  }
  return true;
}

function isQaPassedSupervisorResult(step) {
  const result = step?.observation;
  return step?.status === 'success'
    && result?.ok === true
    && result?.status === 'COMPLETED'
    && result?.qualityGate?.status === 'PASSED';
}

export function hasCompletionEvidence(historySteps) {
  if (!Array.isArray(historySteps) || historySteps.length === 0) return false;
  const lastStep = historySteps.at(-1);
  if (!lastStep || NON_EVIDENCE_TOOLS.has(lastStep.tool)) return false;
  if (lastStep.status !== 'success' || !hasSuccessfulObservation(lastStep.observation)) return false;

  const supervisorSteps = historySteps.filter((step) => step?.tool === 'supervisor_execute_objective');
  const latestSupervisorStep = supervisorSteps.at(-1);
  if (latestSupervisorStep && !isQaPassedSupervisorResult(latestSupervisorStep)) return false;
  if (lastStep.tool === 'supervisor_execute_objective') return isQaPassedSupervisorResult(lastStep);
  return true;
}
