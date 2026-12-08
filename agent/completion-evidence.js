// Completion evidence is intentionally independent of task_complete itself.
const NON_EVIDENCE_TOOLS = new Set([
  'task_complete',
  'task_fail',
  'request_human_approval',
  'browser_wait_ms',
  'browser_wait_for',
  'browser_tabs',
  'browser_new_tab',
  'browser_close_tab',
]);

const BROWSER_ACTION_TOOLS = new Set([
  'browser_click',
  'browser_hover',
  'browser_type',
  'browser_fill',
  'browser_select_option',
  'browser_press',
  'browser_upload_file',
  'browser_drag',
  'browser_evaluate',
]);

const BROWSER_READBACK_TOOLS = new Set([
  'browser_snapshot',
  'browser_get_text',
  'browser_get_page_info',
  'browser_screenshot',
  'browser_wait_for_text',
]);

function hasObservation(step) {
  const value = step?.observation;
  if (value === null || value === undefined) return false;
  if (typeof value === 'object' && !Array.isArray(value) &&
      (value.ok === false || value.success === false || value.status === 'error')) return false;
  if (step?.tool === 'browser_navigate') {
    const autoSnapshot = typeof value.note === 'string' &&
      value.note.startsWith('Auto-snapshot after navigate.');
    const snapshotPayload = Array.isArray(value.elements) || value.snapshot !== undefined;
    if (!autoSnapshot && !snapshotPayload) return false;
  }
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value).length > 0;
  return Boolean(value);
}

export function hasCompletionEvidence(historySteps) {
  if (!Array.isArray(historySteps)) return false;
  const successful = historySteps
    .map((step, index) => ({ step, index }))
    .filter(({ step }) =>
      step &&
      step.status === 'success' &&
      !NON_EVIDENCE_TOOLS.has(step.tool) &&
      hasObservation(step)
    );
  if (successful.length === 0) return false;

  const lastBrowserAction = historySteps.reduce((last, step, index) =>
    step?.status === 'success' && BROWSER_ACTION_TOOLS.has(step.tool) ? index : last, -1);

  if (lastBrowserAction >= 0) {
    const verifiedAfterAction = successful.some(({ step, index }) =>
      index > lastBrowserAction && BROWSER_READBACK_TOOLS.has(step.tool)
    );
    if (!verifiedAfterAction) return false;
  }

  return true;
}
