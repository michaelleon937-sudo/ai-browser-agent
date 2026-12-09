import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { withTenant } from '../../browser/tenant-context.js';
import { agentTools } from '../../control/tools/agent.js';
import { evaluatePolicy } from '../../control/policy.js';
import { __testing } from '../../agent/workspace/index.js';

const cleanupRoots = new Set();
function tenantRoot(tenantId) {
  return withTenant(tenantId, () => {
    const root = __testing.getTenantWorkspaceRoot();
    cleanupRoots.add(root);
    return root;
  });
}
afterEach(() => {
  for (const root of cleanupRoots) fs.rmSync(root, { recursive: true, force: true });
  cleanupRoots.clear();
});

describe('Control workspace tools', () => {
  it('registers tenant-scoped reads and requires explicit approval for writes and checks', async () => {
    const tenantId = 'workspace-control-tools';
    tenantRoot(tenantId);
    expect(evaluatePolicy({ toolName: 'workspace.list_files' }).allow).toBe(true);
    expect(evaluatePolicy({ toolName: 'workspace.write_file', args: {} })).toMatchObject({ allow: false, status: 403 });
    expect(evaluatePolicy({ toolName: 'workspace.run_check', args: { approved: true } }).allow).toBe(true);
    expect(() => agentTools['workspace.write_file']({ path: 'src/app.mjs', content: 'export const answer = 42;\n' })).toThrow(/approval/i);
    const saved = withTenant(tenantId, () => agentTools['workspace.write_file']({ path: 'src/app.mjs', content: 'export const answer = 42;\n', approved: true }));
    expect(saved).toMatchObject({ ok: true, status: 'SAVED', approvalRequired: true });
    const listed = withTenant(tenantId, () => agentTools['workspace.list_files']({}));
    expect(listed.files.some((item) => item.path === 'src/app.mjs')).toBe(true);
    const read = withTenant(tenantId, () => agentTools['workspace.read_file']({ path: 'src/app.mjs' }));
    expect(read.content).toContain('answer = 42');
    const searched = withTenant(tenantId, () => agentTools['workspace.search_files']({ query: 'answer' }));
    expect(searched.results).toHaveLength(1);
    await expect(agentTools['workspace.run_check']({ check: 'syntax', file: 'src/app.mjs' })).rejects.toThrow(/approval/i);
    const check = await withTenant(tenantId, () => agentTools['workspace.run_check']({ check: 'syntax', file: 'src/app.mjs', approved: true }));
    expect(check).toMatchObject({ ok: true, status: 'PASSED', approvalRequired: true });
  });
});
