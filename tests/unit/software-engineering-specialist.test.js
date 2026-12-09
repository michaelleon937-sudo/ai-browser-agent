import { describe, expect, it } from 'vitest';
import {
  classifyObjective,
  planObjective,
  buildObjectivePlanFromProposal,
  listDefaultSpecialists,
  verifyObjectiveDependencies,
} from '../../orchestration/objective-engine.js';
import { selectCapabilities } from '../../orchestration/capabilities.js';

describe('software engineering specialist', () => {
  it('classifies repository implementation work explicitly', () => {
    expect(classifyObjective('Fix a bug in the repository and refactor the source code')).toBe('SOFTWARE_ENGINEERING');
  });

  it('fails closed when natural-language software engineering has no planning-capable model', () => {
    expect(() => planObjective({ objective: 'Fix a bug in the repository' }))
      .toThrow(/planning-capable AI provider or an explicit validated plan/);
  });

  it('exposes bounded GitHub repair tools to a dedicated approval-gated specialist', () => {
    const specialist = listDefaultSpecialists().find((item) => item.id === 'specialist_software_engineering');
    expect(specialist).toBeDefined();
    expect(specialist.allowedTools).toEqual(expect.arrayContaining([
      'github.inspect_repository',
      'github.read_file',
      'github.create_repair_branch',
      'github.modify_file',
      'github.run_tests',
      'github.get_test_results',
      'github.create_pull_request',
      'workspace.list_files',
      'workspace.read_file',
      'workspace.search_files',
      'workspace.write_file',
      'workspace.run_check',
    ]));
    expect(specialist.requiresApprovalFor).toEqual(expect.arrayContaining([
      'github.create_repair_branch',
      'github.modify_file',
      'github.run_tests',
      'github.create_pull_request',
      'workspace.write_file',
      'workspace.run_check',
    ]));
  });


  it('routes repository and terminal work to the software-engineering capability', () => {
    expect(selectCapabilities({ classification: 'SOFTWARE_ENGINEERING', goal: 'Fix a repository bug' }))
      .toContain('software_engineering');
  });

  it('routes orchestration and multi-agent swarm work to the supervisor capability', () => {
    expect(selectCapabilities({ classification: 'SUPERVISOR', goal: 'Coordinate a multi-agent swarm and delegate parallel sub-tasks' }))
      .toContain('supervisor');
  });

  it('requires approval and verifiable least-privilege evidence for workspace checks', () => {
    const unsafe = verifyObjectiveDependencies({
      expectedSteps: [{ id: 'check', tool: 'workspace.run_check' }],
      dependencies: { check: { ok: true, status: 'PASSED', check: 'unit', approvalRequired: true, execution: { sandbox: 'docker', network: 'bridge', rootFilesystem: 'read-write', capabilities: 'all', noNewPrivileges: false, shell: true } } },
    });
    const safe = verifyObjectiveDependencies({
      expectedSteps: [{ id: 'check', tool: 'workspace.run_check' }],
      dependencies: { check: { ok: true, status: 'PASSED', check: 'unit', approvalRequired: true, execution: { sandbox: 'docker', network: 'none', rootFilesystem: 'read-only', capabilities: 'dropped', noNewPrivileges: true, shell: false } } },
    });
    expect(unsafe.passed).toBe(false);
    expect(safe.passed).toBe(true);
  });

  it('builds a validated software-engineering graph with a repair branch and draft PR', () => {
    const plan = buildObjectivePlanFromProposal({
      objective: 'Fix a bug in the repository',
      proposedSteps: [
        { id: 'inspect', tool: 'github.inspect_repository', args: {} },
        { id: 'branch', tool: 'github.create_repair_branch', args: { branch: 'repair/fix-bug' }, dependsOn: ['inspect'] },
        { id: 'edit', tool: 'github.modify_file', args: { path: 'src/bug.js', content: 'fixed', message: 'fix bug' }, dependsOn: ['branch'] },
        { id: 'ci', tool: 'github.run_tests', args: {}, dependsOn: ['edit'] },
        { id: 'results', tool: 'github.get_test_results', args: {}, dependsOn: ['ci'] },
        { id: 'pr', tool: 'github.create_pull_request', args: { title: 'Fix bug', body: 'Validated fix' }, dependsOn: ['results'] },
      ],
      maxSteps: 8,
    });
    expect(plan.steps.map((step) => step.tool)).toContain('quality.verify');
    expect(plan.steps.find((step) => step.id === 'branch').agentId).toBe('specialist_software_engineering');
    expect(plan.steps.find((step) => step.id === 'pr').dependsOn).toContain('results');
  });

  it('blocks final QA unless GitHub Actions concludes successfully and the PR remains draft', () => {
    const ci = verifyObjectiveDependencies({
      expectedSteps: [{ id: 'ci', tool: 'github.get_test_results' }],
      dependencies: { ci: { ok: true, latest: { status: 'in_progress', conclusion: null } } },
    });
    const pr = verifyObjectiveDependencies({
      expectedSteps: [{ id: 'pr', tool: 'github.create_pull_request' }],
      dependencies: { pr: { ok: true, draft: false, merged: true } },
    });
    expect(ci.passed).toBe(false);
    expect(pr.passed).toBe(false);
  });
});
