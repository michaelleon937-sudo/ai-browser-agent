import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { evaluatePolicy, isAllowedTool, isMutatingTool, requiresApproval } from '../../control/policy.js';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'github-repair-tools-'));
process.env.DATA_DIR = tmpRoot;
process.env.NODE_ENV = 'test';
process.env.GITHUB_TOKEN = 'test-token';
process.env.GITHUB_OWNER = 'example-owner';
process.env.GITHUB_REPO = 'example-repo';
process.env.GITHUB_DEFAULT_BRANCH = 'master';

const { createRepairBranch, createPullRequest, runTests, modifyFile, getTestResults } = await import('../../control/tools/github.js');

function response(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() { return body == null ? '' : JSON.stringify(body); },
  };
}

beforeEach(() => vi.stubGlobal('fetch', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

describe('safe GitHub repair workflow', () => {
  it('registers every repository mutation behind explicit approval', () => {
    for (const name of ['github.create_repair_branch', 'github.run_tests', 'github.modify_file', 'github.create_pull_request']) {
      expect(isAllowedTool(name)).toBe(true);
      expect(isMutatingTool(name)).toBe(true);
      expect(requiresApproval(name)).toBe(true);
      expect(evaluatePolicy({ toolName: name, args: {} }).allow).toBe(false);
    }
    expect(isAllowedTool('github.get_test_results')).toBe(true);
    expect(isMutatingTool('github.get_test_results')).toBe(false);
  });

  it('requires approval before creating a repair branch', async () => {
    await expect(createRepairBranch({ branch: 'repair/fix-one' })).rejects.toMatchObject({ status: 403 });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('requires a deterministic repair branch name', async () => {
    await expect(createRepairBranch({ approved: true })).rejects.toMatchObject({ status: 400 });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('creates only a repair branch from the repository default branch', async () => {
    fetch
      .mockResolvedValueOnce(response({ default_branch: 'master', full_name: 'example-owner/example-repo' }))
      .mockResolvedValueOnce(response({ object: { sha: 'base-sha' } }))
      .mockResolvedValueOnce(response({ ref: 'refs/heads/repair/fix-one', object: { sha: 'branch-sha' } }));

    const result = await createRepairBranch({ branch: 'repair/fix-one', approved: true });
    expect(result).toMatchObject({ ok: true, created: true, reused: false, branch: 'repair/fix-one', baseBranch: 'master', baseSha: 'base-sha' });
    expect(fetch).toHaveBeenNthCalledWith(3, expect.stringContaining('/git/refs'), expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ ref: 'refs/heads/repair/fix-one', sha: 'base-sha' }),
    }));
  });

  it('reuses an existing repair branch after a duplicate-create response', async () => {
    fetch
      .mockResolvedValueOnce(response({ default_branch: 'master', full_name: 'example-owner/example-repo' }))
      .mockResolvedValueOnce(response({ object: { sha: 'base-sha' } }))
      .mockResolvedValueOnce(response({ message: 'Reference already exists' }, 422))
      .mockResolvedValueOnce(response({ object: { sha: 'existing-head-sha' } }));
    const result = await createRepairBranch({ branch: 'repair/fix-one', approved: true });
    expect(result).toMatchObject({ ok: true, created: false, reused: true, branch: 'repair/fix-one', headSha: 'existing-head-sha' });
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it('rejects attempts to base repair branches on a non-default branch', async () => {
    fetch.mockResolvedValueOnce(response({ default_branch: 'master' }));
    await expect(createRepairBranch({ branch: 'repair/fix-one', baseBranch: 'main', approved: true }))
      .rejects.toMatchObject({ status: 403 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('creates a draft PR only and returns an existing open PR idempotently', async () => {
    fetch
      .mockResolvedValueOnce(response({ default_branch: 'master', full_name: 'example-owner/example-repo' }))
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response({ number: 42, title: 'Fix issue', html_url: 'https://github.com/example-owner/example-repo/pull/42', draft: true, head: { ref: 'repair/fix-one' }, base: { ref: 'master' } }));

    const result = await createPullRequest({ branch: 'repair/fix-one', title: 'Fix issue', body: 'Tested on CI', approved: true });
    expect(result).toMatchObject({ ok: true, created: true, draft: true, number: 42, merged: false });
    const requestBody = JSON.parse(fetch.mock.calls[2][1].body);
    expect(requestBody).toMatchObject({ draft: true, base: 'master', head: 'repair/fix-one', maintainer_can_modify: false });
  });

  it('reuses an existing open PR instead of creating a duplicate', async () => {
    fetch
      .mockResolvedValueOnce(response({ default_branch: 'master' }))
      .mockResolvedValueOnce(response([{ number: 42, title: 'Existing', html_url: 'https://example.test/pr/42', draft: true }]));
    const result = await createPullRequest({ branch: 'repair/fix-one', title: 'Fix issue', approved: true });
    expect(result).toMatchObject({ created: false, number: 42 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('requires approval and a repair branch before dispatching CI', async () => {
    await expect(runTests({ ref: 'master' })).rejects.toMatchObject({ status: 403 });
    await expect(runTests({ ref: 'repair/fix-one' })).rejects.toMatchObject({ status: 403 });
    fetch
      .mockResolvedValueOnce(response({ object: { sha: 'head-sha' } }))
      .mockResolvedValueOnce(response({ workflow_runs: [] }))
      .mockResolvedValueOnce(response(null, 204));
    const result = await runTests({ ref: 'repair/fix-one', approved: true });
    expect(result).toMatchObject({ dispatched: true, reused: false, ref: 'repair/fix-one', headSha: 'head-sha' });
  });

  it('returns the exact commit SHA and dispatch timestamp for CI polling', async () => {
    fetch
      .mockResolvedValueOnce(response({ object: { sha: 'head-sha' } }))
      .mockResolvedValueOnce(response({ workflow_runs: [] }))
      .mockResolvedValueOnce(response(null, 204));
    const result = await runTests({ ref: 'repair/fix-one', approved: true });
    expect(result.dispatchedAt).toBeTruthy();
    expect(result.ref).toBe('repair/fix-one');
    expect(result.headSha).toBe('head-sha');
  });

  it('reuses an in-progress Verify run for the exact repair commit', async () => {
    fetch
      .mockResolvedValueOnce(response({ object: { sha: 'head-sha' } }))
      .mockResolvedValueOnce(response({ workflow_runs: [{ id: 77, event: 'workflow_dispatch', head_branch: 'repair/fix-one', head_sha: 'head-sha', status: 'in_progress', created_at: new Date().toISOString(), html_url: 'https://github.com/owner/repo/actions/runs/77' }] }));
    const result = await runTests({ ref: 'repair/fix-one', approved: true });
    expect(result).toMatchObject({ ok: true, dispatched: false, reused: true, runId: 77, headSha: 'head-sha' });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('polls the matching repair branch and requires a successful conclusion when requested', async () => {
    fetch
      .mockResolvedValueOnce(response({ workflow_runs: [{ id: 99, status: 'completed', conclusion: 'success', head_branch: 'repair/fix-one', head_sha: 'head-sha', created_at: '2026-12-07T00:00:00Z', html_url: 'https://example.test/run/99' }] }))
      .mockResolvedValueOnce(response({ jobs: [{ id: 1, name: 'Verify', status: 'completed', conclusion: 'success' }] }));
    const result = await getTestResults({ ref: 'repair/fix-one', after: '2026-12-06T00:00:00Z', headSha: 'head-sha', requireSuccess: true });
    expect(result.latest).toMatchObject({ id: 99, headBranch: 'repair/fix-one', headSha: 'head-sha', conclusion: 'success' });
    expect(result.jobs[0].conclusion).toBe('success');
    expect(fetch.mock.calls[0][0]).toContain('branch=repair%2Ffix-one');
  });

  it('fails closed when required CI has not concluded successfully', async () => {
    fetch.mockResolvedValueOnce(response({ workflow_runs: [{ id: 100, status: 'in_progress', conclusion: null, head_branch: 'repair/fix-one', created_at: new Date().toISOString() }] }));
    await expect(getTestResults({ ref: 'repair/fix-one', requireSuccess: true })).rejects.toMatchObject({ status: 409 });
  });

  it('does not swallow non-404 GitHub errors when reading the target file SHA', async () => {
    fetch.mockResolvedValueOnce(response({ message: 'forbidden' }, 403));
    await expect(modifyFile({ branch: 'repair/fix-one', path: 'src/index.js', content: 'x', message: 'fix', approved: true }))
      .rejects.toMatchObject({ status: 403 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('does not create a duplicate commit when file content is unchanged', async () => {
    fetch.mockResolvedValueOnce(response({ sha: 'blob-sha', encoding: 'base64', content: Buffer.from('same content', 'utf8').toString('base64'), html_url: 'https://github.com/example-owner/example-repo/blob/repair/fix-one/file.txt' }));
    const result = await modifyFile({ branch: 'repair/fix-one', path: 'file.txt', content: 'same content', message: 'No-op update', approved: true });
    expect(result).toMatchObject({ ok: true, unchanged: true, contentSha: 'blob-sha' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
