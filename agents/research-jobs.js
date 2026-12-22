import { nanoid } from 'nanoid';
import { tasks, kv, getDbForTenant, LEGACY_TENANT } from '../database/index.js';
import { emit, FLEET_EVENTS } from './fleet.js';
export const RESEARCH_ALLOWED_TOOLS = Object.freeze([
  'browser_navigate', 'browser_snapshot', 'browser_get_text', 'browser_get_page_info',
  'browser_screenshot', 'web_search', 'analyze_prospect_page', 'analyze_opportunity',
  'task_complete', 'task_fail',
]);
const jobKey = (id) => `research:job:${id}`;
const nowIso = () => new Date().toISOString();
const BROWSER_LOCK_KEY = 'system:research-browser-lock';
function acquireResearchBrowserLock() {
  const db = getDbForTenant(LEGACY_TENANT);
  const now = Date.now();
  const nonce = nanoid(12);
  const value = JSON.stringify({ nonce, expiresAt: now + 15 * 60 * 1000 });
  const existing = db.prepare('SELECT value FROM kv_store WHERE key = ?').get(BROWSER_LOCK_KEY);
  if (existing) {
    let expiresAt = 0;
    try { expiresAt = Number(JSON.parse(existing.value)?.expiresAt || 0); } catch { expiresAt = 0; }
    if (expiresAt > now) return null;
    const updated = db.prepare('UPDATE kv_store SET value = ?, updated_at = ? WHERE key = ? AND value = ?')
      .run(value, nowIso(), BROWSER_LOCK_KEY, existing.value);
    return updated.changes > 0 ? nonce : null;
  }
  const inserted = db.prepare('INSERT OR IGNORE INTO kv_store (key, value, updated_at) VALUES (?, ?, ?)')
    .run(BROWSER_LOCK_KEY, value, nowIso());
  return inserted.changes > 0 ? nonce : null;
}
function releaseResearchBrowserLock(nonce) {
  if (!nonce) return;
  const db = getDbForTenant(LEGACY_TENANT);
  const existing = db.prepare('SELECT value FROM kv_store WHERE key = ?').get(BROWSER_LOCK_KEY);
  if (!existing) return;
  let current;
  try { current = JSON.parse(existing.value); } catch { return; }
  if (current?.nonce === nonce) db.prepare('DELETE FROM kv_store WHERE key = ? AND value = ?').run(BROWSER_LOCK_KEY, existing.value);
}
export function createResearchJob({ url, goal, purpose = '', agents = [], plan = null, maxSteps = 8 } = {}) {
  if (!url || !goal || !Array.isArray(agents) || agents.length < 1 || agents.length > 8) throw new Error('Research job requires a URL, goal, and 1-8 agents.');
  const id = nanoid(14);
  const createdAt = nowIso();
  const job = {
    id, status: 'queued', url, goal, purpose, plan, createdAt, updatedAt: createdAt,
    completedAt: null, activeAgentId: null, totalAgents: agents.length,
    completedAgents: 0, failedAgents: 0, agents: [], summary: null, sources: [],
  };
  for (let index = 0; index < agents.length; index += 1) {
    const agent = agents[index];
    const taskGoal = [
      `You are the ${agent.name} research specialist (${agent.type || 'research'}).`,
      agent.description ? `Specialist focus: ${agent.description}` : '',
      Array.isArray(agent.capabilities) ? `Relevant capabilities: ${agent.capabilities.join(', ')}` : '',
      `Research target: ${url}`,
      `Primary objective: ${goal}`,
      purpose ? `Additional purpose: ${purpose}` : '',
      'Research-only safety policy: use public web search and public pages only. Do not log in, submit forms, click purchase/send/submit buttons, send messages, contact people, create proposals, change CRM records, publish, deploy, or make purchases.',
      'Use only the available read-only browser and search tools. Corroborate important claims with multiple sources where possible. Return a structured report with key findings, evidence, source URLs, confidence, risks, and recommended next steps. Clearly label unknowns; never invent facts.',
    ].filter(Boolean).join(String.fromCharCode(10));
    const metadata = {
      oneShot: true, researchJobId: id, researchAgentId: agent.id,
      researchAgentName: agent.name, allowedTools: RESEARCH_ALLOWED_TOOLS,
      maxSteps: Math.min(12, Math.max(4, Number(maxSteps) || 8)), retryCount: 0,
    };
    const task = tasks.create({
      name: `Research ${agent.name}: ${String(url).slice(0, 70)}`,
      goal: taskGoal, cronExpression: '* * * * *', timezone: 'UTC', metadata,
    });
    tasks.update(task.id, { nextRunAt: index === 0 ? createdAt : null });
    job.agents.push({ id: agent.id, name: agent.name, type: agent.type || 'research', taskId: task.id, status: 'queued', retryCount: 0, result: null, error: null, runId: null });
  }
  kv.set(jobKey(id), job);
  emit(FLEET_EVENTS.JOURNEY_PLANNED, { jobId: id, url, goal, agentCount: agents.length, tenantScoped: true });
  return job;
}
export function getResearchJob(id) {
  if (!id || typeof id !== 'string') return null;
  return kv.get(jobKey(id)) || null;
}
export function markResearchAgentStarted(jobId, agentId) {
  const job = getResearchJob(jobId);
  if (!job) return null;
  const agent = job.agents.find((item) => item.id === agentId);
  if (!agent) return job;
  agent.status = 'running';
  agent.startedAt = nowIso();
  job.status = 'running';
  job.activeAgentId = agentId;
  job.updatedAt = nowIso();
  kv.set(jobKey(jobId), job);
  emit(FLEET_EVENTS.AGENT_STARTED, { jobId, agentId, tenantScoped: true });
  return job;
}
function finishResearchAgent(job, agent, { runId, status, result, error }) {
  agent.status = status;
  agent.runId = runId || null;
  agent.result = result ? String(result).slice(0, 30000) : null;
  agent.error = error ? String(error).slice(0, 2000) : null;
  agent.finishedAt = nowIso();
  job.activeAgentId = null;
  job.completedAgents = job.agents.filter((item) => item.status === 'success' || item.status === 'failed').length;
  job.failedAgents = job.agents.filter((item) => item.status === 'failed').length;
  const next = job.agents.find((item) => item.status === 'queued');
  if (next) {
    job.status = 'running';
    tasks.update(next.taskId, { nextRunAt: nowIso() });
  } else {
    job.status = job.failedAgents === 0 ? 'completed' : (job.completedAgents === job.failedAgents ? 'failed' : 'partial');
    job.completedAt = nowIso();
    job.summary = job.agents.map((item) => `## ${item.name}${String.fromCharCode(10)}${item.result || item.error || 'No result returned.'}`).join(String.fromCharCode(10, 10)).slice(0, 100000);
    const urls = job.summary.split(/[\s<>()\[\]]+/).filter((value) => value.startsWith('https://') || value.startsWith('http://')).map((value) => value.replace(/[.,;]+$/, ''));
    job.sources = [...new Set(urls)].slice(0, 200);
    emit(FLEET_EVENTS.JOURNEY_COMPLETED, { jobId: job.id, status: job.status, completedAgents: job.completedAgents, failedAgents: job.failedAgents, tenantScoped: true });
  }
  job.updatedAt = nowIso();
  kv.set(jobKey(job.id), job);
  return job;
}
export function recordResearchAgentResult(jobId, agentId, result = {}) {
  const job = getResearchJob(jobId);
  if (!job) return null;
  const agent = job.agents.find((item) => item.id === agentId);
  if (!agent) return job;
  return finishResearchAgent(job, agent, result);
}
export function recoverStaleResearchTask(taskId, metadata = {}) {
  const job = getResearchJob(metadata.researchJobId);
  if (!job) return;
  const agent = job.agents.find((item) => item.id === metadata.researchAgentId);
  if (!agent) return;
  if (job.activeAgentId === agent.id) job.activeAgentId = null;
  agent.status = 'queued';
  agent.error = 'Recovered after a stale worker lease.';
  job.status = 'queued';
  job.updatedAt = nowIso();
  kv.set(jobKey(job.id), job);
  tasks.setStatus(taskId, 'idle', { errorMessage: 'Recovered stale research worker lease.' });
  tasks.update(taskId, { cronExpression: '* * * * *', nextRunAt: nowIso() });
}
export async function runResearchAgentTask(taskId, metadata = {}) {
  const jobId = metadata.researchJobId;
  const agentId = metadata.researchAgentId;
  const lockNonce = acquireResearchBrowserLock();
  if (!lockNonce) {
    tasks.setNextRun(taskId, new Date(Date.now() + 30000).toISOString());
    return { status: 'queued', error: 'Shared browser session is busy; task deferred.' };
  }
  markResearchAgentStarted(jobId, agentId);
  try {
    let result;
    try {
      const { runAgent } = await import('../agent/index.js');
      result = await runAgent({ taskId, allowedTools: metadata.allowedTools || RESEARCH_ALLOWED_TOOLS, maxSteps: metadata.maxSteps || 8 });
    } catch (error) {
      result = { status: 'failed', error: error?.message || String(error) };
    }
    if (result?.status === 'success') {
      tasks.update(taskId, { cronExpression: null, nextRunAt: null });
      recordResearchAgentResult(jobId, agentId, { runId: result.runId, status: 'success', result: result.result });
      return result;
    }
    const retryCount = Number(metadata.retryCount || 0);
    if (retryCount < 2) {
      const retryAt = new Date(Date.now() + (retryCount + 1) * 60000).toISOString();
      const nextMetadata = { ...metadata, retryCount: retryCount + 1 };
      const job = getResearchJob(jobId);
      if (job) {
        const agent = job.agents.find((item) => item.id === agentId);
        if (agent) { agent.status = 'queued'; agent.retryCount = retryCount + 1; agent.error = result?.error || 'Agent run failed; retry queued.'; }
        job.activeAgentId = null; job.status = 'queued'; job.updatedAt = nowIso(); kv.set(jobKey(jobId), job);
      }
      tasks.update(taskId, { cronExpression: '* * * * *', nextRunAt: retryAt, metadata: nextMetadata });
      tasks.setStatus(taskId, 'idle', { lastStatus: 'retrying', errorMessage: result?.error || 'Research agent failed; retry queued.' });
      return result;
    }
    tasks.update(taskId, { cronExpression: null, nextRunAt: null });
    recordResearchAgentResult(jobId, agentId, { runId: result?.runId, status: 'failed', error: result?.error || 'Research agent failed after retries.' });
    return result;
  } finally {
    releaseResearchBrowserLock(lockNonce);
  }
}
