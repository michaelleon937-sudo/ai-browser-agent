// control/tools/github.js
// Safe GitHub engineering operations. Writes are limited to repair/* branches;
// pull requests are always drafts and this module never merges or deploys.

import { config } from '../../config/index.js';

function githubConfig() {
  return config.control.github;
}

function missingCredsError() {
  const err = new Error('GitHub credentials missing. Set GITHUB_TOKEN (repo + workflow scope). Optional: GITHUB_OWNER, GITHUB_REPO');
  err.status = 503;
  err.code = 'GITHUB_NOT_CONFIGURED';
  throw err;
}

function requireApproval(tool, args) {
  if (args.approved !== true) {
    const err = new Error(`${tool} requires approved=true`);
    err.status = 403;
    throw err;
  }
}

function validateRepairBranch(value) {
  const branch = String(value || '');
  if (!/^repair\/[a-z0-9][a-z0-9._-]{1,80}$/.test(branch) || branch.includes('..')) {
    const err = new Error('branch must use the safe repair/<lowercase-slug> format');
    err.status = 400;
    throw err;
  }
  return branch;
}

async function gh(path, { method = 'GET', body } = {}) {
  const { token, owner, repo } = githubConfig();
  if (!token) missingCredsError();
  const url = path.startsWith('http') ? path : `https://api.github.com/repos/${owner}/${repo}${path}`;
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'ai-browser-agent-control',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  if (!res.ok) {
    const err = new Error(data?.message || `GitHub API ${res.status}`);
    err.status = res.status;
    err.details = data;
    throw err;
  }
  return data;
}

async function repositoryInfo() {
  const info = await gh('');
  const defaultBranch = String(info.default_branch || githubConfig().defaultBranch || 'master');
  return { info, defaultBranch };
}

export async function inspectRepository() {
  const { token, owner, repo } = githubConfig();
  if (!token) missingCredsError();
  const { info: repoInfo } = await repositoryInfo();
  const branches = await gh('/branches?per_page=20');
  return {
    ok: true,
    repository: {
      fullName: repoInfo.full_name || `${owner}/${repo}`,
      defaultBranch: repoInfo.default_branch,
      htmlUrl: repoInfo.html_url,
      pushedAt: repoInfo.pushed_at,
    },
    branches: (branches || []).map((b) => ({ name: b.name, sha: b.commit?.sha })),
  };
}

export async function readFile(args = {}) {
  if (!args.path) {
    const err = new Error('path is required');
    err.status = 400;
    throw err;
  }
  const ref = args.ref || args.branch || githubConfig().defaultBranch;
  const data = await gh(`/contents/${encodeURI(args.path)}?ref=${encodeURIComponent(ref)}`);
  let content = data.content;
  if (data.encoding === 'base64' && content) content = Buffer.from(content, 'base64').toString('utf8');
  return { ok: true, path: data.path, sha: data.sha, encoding: 'utf8', content };
}

export async function createRepairBranch(args = {}) {
  requireApproval('github.create_repair_branch', args);
  if (!args.branch) { const err = new Error('A deterministic repair branch name is required'); err.status = 400; throw err; }
  const branch = validateRepairBranch(args.branch);
  const { info, defaultBranch } = await repositoryInfo();
  if (args.baseBranch && args.baseBranch !== defaultBranch) {
    const err = new Error(`Repair branches must be based on repository default branch ${defaultBranch}`);
    err.status = 403;
    throw err;
  }
  const base = await gh(`/git/ref/heads/${encodeURIComponent(defaultBranch)}`);
  const sha = base?.object?.sha;
  if (!sha) {
    const err = new Error('Unable to resolve the repository default branch commit');
    err.status = 502;
    throw err;
  }
  let created;
  let reused = false;
  try {
    created = await gh('/git/refs', { method: 'POST', body: { ref: 'refs/heads/' + branch, sha } });
  } catch (error) {
    if (error.status !== 422) throw error;
    try { created = await gh('/git/ref/heads/' + encodeURIComponent(branch)); reused = true; } catch { throw error; }
  }
  return { ok: true, created: !reused, reused, branch, baseBranch: defaultBranch, baseSha: sha, headSha: created?.object?.sha || sha, repository: info.full_name, htmlUrl: info.html_url ? info.html_url + '/tree/' + encodeURIComponent(branch) : null };
}

export async function runTests(args = {}) {
  requireApproval('github.run_tests', args);
  const ref = validateRepairBranch(args.ref || args.branch);
  const branchRef = await gh('/git/ref/heads/' + encodeURIComponent(ref));
  const headSha = branchRef?.object?.sha;
  if (!headSha) { const err = new Error('Unable to resolve the repair branch head commit'); err.status = 502; throw err; }
  const recent = await gh('/actions/workflows/verify.yml/runs?branch=' + encodeURIComponent(ref) + '&event=workflow_dispatch&per_page=10');
  const cutoff = Date.now() - 5 * 60 * 1000;
  const reusable = (recent.workflow_runs || []).filter((run) => run.event === 'workflow_dispatch' && run.head_branch === ref && run.head_sha === headSha).filter((run) => run.status !== 'completed' || Date.parse(run.created_at) >= cutoff).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0];
  if (reusable) return { ok: true, dispatched: false, reused: true, workflow: 'verify.yml', ref, headSha, dispatchedAt: reusable.created_at, runId: reusable.id, runStatus: reusable.status, runUrl: reusable.html_url };
  const dispatchedAt = new Date().toISOString();
  const data = await gh('/actions/workflows/verify.yml/dispatches', { method: 'POST', body: { ref } });
  return { ok: true, dispatched: true, reused: false, workflow: 'verify.yml', ref, headSha, dispatchedAt, note: 'Use github.get_test_results to poll the exact repair-branch commit', dispatch: data };
}

export async function getTestResults(args = {}) {
  const waitMs = Math.min(180000, Math.max(0, Number(args.waitForCompletionMs) || 0));
  const deadline = Date.now() + waitMs;
  const afterMs = args.after ? Date.parse(args.after) || 0 : 0;
  const ref = args.ref ? validateRepairBranch(args.ref) : null;
  const expectedHeadSha = args.headSha ? String(args.headSha) : null;
  let run = null;
  let jobs = [];

  do {
    if (args.runId) {
      run = await gh('/actions/runs/' + encodeURIComponent(args.runId));
      if ((ref && run.head_branch !== ref) || (expectedHeadSha && run.head_sha !== expectedHeadSha)) { const err = new Error('Workflow run does not match the approved repair branch commit'); err.status = 409; throw err; }
    } else {
      const query = '/actions/workflows/verify.yml/runs?per_page=20' + (ref ? '&branch=' + encodeURIComponent(ref) : '');
      const list = await gh(query);
      const candidates = (list.workflow_runs || [])
        .filter((item) => !ref || item.head_branch === ref)
        .filter((item) => !afterMs || Date.parse(item.created_at) >= afterMs)
        .filter((item) => !expectedHeadSha || item.head_sha === expectedHeadSha)
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
      run = candidates[0] || null;
    }

    if (!waitMs || (run && run.status === 'completed') || Date.now() >= deadline) break;
    await new Promise((resolve) => setTimeout(resolve, Math.min(5000, Math.max(0, deadline - Date.now()))));
  } while (Date.now() <= deadline);

  if (run && run.id) {
    try {
      const jobData = await gh('/actions/runs/' + encodeURIComponent(run.id) + '/jobs');
      jobs = (jobData.jobs || []).map((j) => ({ id: j.id, name: j.name, status: j.status, conclusion: j.conclusion }));
    } catch { jobs = []; }
  }

  if (!run) {
    if (args.requireSuccess) {
      const err = new Error('No matching Verify workflow run was found for the repair branch');
      err.status = 409;
      throw err;
    }
    return { ok: true, run: null, latest: null, runs: [], jobs };
  }

  const summary = {
    id: run.id,
    status: run.status,
    conclusion: run.conclusion,
    htmlUrl: run.html_url,
    headBranch: run.head_branch,
    headSha: run.head_sha,
    event: run.event,
    createdAt: run.created_at,
  };
  if (args.requireSuccess && (run.status !== 'completed' || run.conclusion !== 'success')) {
    const err = new Error('Verify workflow did not succeed (status=' + run.status + ', conclusion=' + (run.conclusion || 'pending') + ')');
    err.status = 409;
    err.details = { run: summary, jobs };
    throw err;
  }
  return { ok: true, run: summary, latest: summary, runs: [summary], jobs };
}

export async function modifyFile(args = {}) {
  const branch = validateRepairBranch(args.branch);
  requireApproval('github.modify_file', args);
  if (!args.path || args.content == null || !args.message) {
    const err = new Error('path, content, and message are required');
    err.status = 400;
    throw err;
  }
  if (args.force) {
    const err = new Error('force push is forbidden');
    err.status = 403;
    throw err;
  }
  if (!githubConfig().token) missingCredsError();
  let sha;
  const desiredContent = Buffer.from(String(args.content), 'utf8').toString('base64');
  try {
    const existing = await gh('/contents/' + encodeURI(args.path) + '?ref=' + encodeURIComponent(branch));
    sha = existing.sha;
    if (existing.encoding === 'base64' && String(existing.content || '').replaceAll(String.fromCharCode(10), '').replaceAll(String.fromCharCode(13), '').replaceAll(' ', '').replaceAll(String.fromCharCode(9), '') === desiredContent) {
      return { ok: true, unchanged: true, path: args.path, branch, contentSha: existing.sha, htmlUrl: existing.html_url };
    }
  } catch (error) {
    if (error.status !== 404) throw error;
  }
  const body = { message: args.message, content: desiredContent, branch };
  if (sha) body.sha = sha;
  const result = await gh(`/contents/${encodeURI(args.path)}`, { method: 'PUT', body });
  return { ok: true, path: args.path, branch, commitSha: result.commit?.sha, htmlUrl: result.content?.html_url };
}

export async function createPullRequest(args = {}) {
  requireApproval('github.create_pull_request', args);
  const branch = validateRepairBranch(args.branch);
  const title = String(args.title || '').trim();
  const body = String(args.body || '').trim();
  if (!title || title.length > 256 || body.length > 20_000) {
    const err = new Error('A PR title (1-256 characters) and body (max 20,000 characters) are required');
    err.status = 400;
    throw err;
  }
  const { info, defaultBranch } = await repositoryInfo();
  if (args.baseBranch && args.baseBranch !== defaultBranch) {
    const err = new Error(`Draft PRs must target repository default branch ${defaultBranch}`);
    err.status = 403;
    throw err;
  }
  const { owner } = githubConfig();
  const query = `/pulls?state=open&head=${encodeURIComponent(`${owner}:${branch}`)}&base=${encodeURIComponent(defaultBranch)}`;
  const existing = await gh(query);
  if (Array.isArray(existing) && existing.length) {
    const pr = existing[0];
    return { ok: true, created: false, draft: Boolean(pr.draft), number: pr.number, title: pr.title, htmlUrl: pr.html_url, head: branch, base: defaultBranch };
  }
  const pr = await gh('/pulls', {
    method: 'POST',
    body: {
      title,
      head: branch,
      base: defaultBranch,
      body,
      draft: true,
      maintainer_can_modify: false,
    },
  });
  return {
    ok: true,
    created: true,
    draft: true,
    number: pr.number,
    title: pr.title,
    htmlUrl: pr.html_url,
    head: branch,
    base: defaultBranch,
    merged: false,
  };
}

export const githubTools = {
  'github.inspect_repository': inspectRepository,
  'github.read_file': readFile,
  'github.create_repair_branch': createRepairBranch,
  'github.run_tests': runTests,
  'github.get_test_results': getTestResults,
  'github.modify_file': modifyFile,
  'github.create_pull_request': createPullRequest,
};
