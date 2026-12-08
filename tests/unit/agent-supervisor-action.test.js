import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { runObjectiveMock, buildPlanMock, listDefaultSpecialistsMock } = vi.hoisted(() => ({
  runObjectiveMock: vi.fn(),
  buildPlanMock: vi.fn(),
  listDefaultSpecialistsMock: vi.fn(),
}));
vi.mock('../../orchestration/objective-engine.js', () => ({
  runObjective: runObjectiveMock,
  buildObjectivePlanFromProposal: buildPlanMock,
  listDefaultSpecialists: listDefaultSpecialistsMock,
}));

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-supervisor-action-'));
process.env.DATA_DIR = tmpRoot;
process.env.NODE_ENV = 'test';

const { executeAction } = await import('../../agent/index.js');
const { ACTION_TOOLS, isKnownTool, isSensitive } = await import('../../agent/ai/index.js');
const { config } = await import('../../config/index.js');
const previousApproval = config.agent.humanApprovalRequired;

afterEach(() => {
  runObjectiveMock.mockReset();
  buildPlanMock.mockReset();
  listDefaultSpecialistsMock.mockReset();
  config.agent.humanApprovalRequired = previousApproval;
});

describe('agent supervisor objective action', () => {
  it('is exposed as a known model tool and always requires human approval', () => {
    config.agent.humanApprovalRequired = false;
    expect(isKnownTool('supervisor_execute_objective')).toBe(true);
    expect(ACTION_TOOLS.some((tool) => tool.name === 'supervisor_execute_objective')).toBe(true);
    expect(isSensitive('supervisor_execute_objective')).toBe(true);
  });

  it('discovers the real registered specialist catalog without approval', async () => {
    config.agent.humanApprovalRequired = true;
    const specialists = [{ id: 'specialist_software_engineering', allowedTools: ['github.inspect_repository'] }];
    listDefaultSpecialistsMock.mockReturnValue(specialists);
    expect(isKnownTool('supervisor_get_capabilities')).toBe(true);
    expect(ACTION_TOOLS.some((tool) => tool.name === 'supervisor_get_capabilities')).toBe(true);
    expect(isSensitive('supervisor_get_capabilities')).toBe(false);
    const result = await executeAction({ tool: 'supervisor_get_capabilities', args: {} }, {});
    expect(result.specialists).toEqual(specialists);
  });

  it('refuses to execute a supervisor plan without an approved human decision', async () => {
    await expect(executeAction({
      tool: 'supervisor_execute_objective',
      args: { objective: 'Fix a repository bug', plan: { steps: [{ id: 'inspect', tool: 'github.inspect_repository', args: {} }] } },
    }, { humanApproved: false })).rejects.toThrow(/explicit human approval/);
    expect(runObjectiveMock).not.toHaveBeenCalled();
  });

  it('does not turn the outer supervisor approval into blanket specialist-step approval', async () => {
    const proposedSteps = [
      { id: 'inspect', tool: 'github.inspect_repository', args: {} },
      { id: 'branch', tool: 'github.create_repair_branch', args: { branch: 'repair/fix-bug' }, dependsOn: ['inspect'] },
    ];
    const validatedPlan = { objective: 'Fix a repository bug', steps: proposedSteps };
    buildPlanMock.mockReturnValue(validatedPlan);
    runObjectiveMock.mockResolvedValue({ ok: true, status: 'completed', taskId: 'objective-task' });

    const result = await executeAction({
      tool: 'supervisor_execute_objective',
      args: { objective: 'Fix a repository bug', plan: { steps: proposedSteps }, maxSteps: 8 },
    }, { humanApproved: true, taskId: 'task-supervisor-1' });

    expect(buildPlanMock).toHaveBeenCalledWith({
      objective: 'Fix a repository bug',
      proposedSteps,
      maxSteps: 8,
    });
    expect(runObjectiveMock).toHaveBeenCalledWith(expect.objectContaining({
      objective: 'Fix a repository bug',
      plan: validatedPlan,
      approvedStepIds: [],
      taskId: 'task-supervisor-1',
      resume: false,
      maxSteps: 8,
    }), expect.any(Object));
    expect(result.status).toBe('completed');
  });
});
