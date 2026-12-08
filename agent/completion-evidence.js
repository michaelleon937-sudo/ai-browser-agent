// Completion evidence is intentionally independent of task_complete itself.
const NON_EVIDENCE_TOOLS = new Set([
  'task_complete', 'task_fail', 'request_human_approval',
  'browser_wait_ms', 'browser_wait_for', 'browser_tabs', 'browser_new_tab', 'browser_close_tab',
]);
const BROWSER_ACTION_TOOLS = new Set([
  'browser_click', 'browser_hover', 'browser_type', 'browser_fill', 'browser_select_option',
  'browser_press', 'browser_upload_file', 'browser_drag', 'browser_evaluate',
]);
const BROWSER_READBACK_TOOLS = new Set([
  'browser_snapshot', 'browser_get_text', 'browser_get_page_info', 'browser_screenshot', 'browser_wait_for_text',
]);
const FAILED_RESULT_STATUSES = new Set([
  'FAILED', 'BLOCKED', 'CANCELLED', 'AWAITING_APPROVAL', 'PARTIALLY_COMPLETED',
]);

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

function hasObservation(step) {
  const value = step?.observation;
  if (!hasSuccessfulObservation(value)) return false;
  if (step?.tool === 'browser_navigate') {
    const autoSnapshot = typeof value.note === 'string' && value.note.startsWith('Auto-snapshot after navigate.');
    const snapshotPayload = Array.isArray(value.elements) || value.snapshot !== undefined;
    if (!autoSnapshot && !snapshotPayload) return false;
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
  if (lastStep.status !== 'success' || !hasObservation(lastStep)) return false;

  const supervisorSteps = historySteps.filter((step) => step?.tool === 'supervisor_execute_objective');
  const latestSupervisorStep = supervisorSteps.at(-1);
  if (latestSupervisorStep && !isQaPassedSupervisorResult(latestSupervisorStep)) return false;
  if (lastStep.tool === 'supervisor_execute_objective') return isQaPassedSupervisorResult(lastStep);

  const lastBrowserAction = historySteps.reduce((last, step, index) =>
    step?.status === 'success' && BROWSER_ACTION_TOOLS.has(step.tool) ? index : last, -1);
  if (lastBrowserAction >= 0) {
    const verifiedAfterAction = historySteps.some((step, index) =>
      index > lastBrowserAction
      && step?.status === 'success'
      && BROWSER_READBACK_TOOLS.has(step.tool)
      && hasObservation(step));
    if (!verifiedAfterAction) return false;
  }
  return true;
}
