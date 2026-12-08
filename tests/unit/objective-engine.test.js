import { describe,it,expect } from 'vitest';
import { classifyObjective,planObjective,validateObjectivePlan,buildObjectivePlanFromProposal } from '../../orchestration/objective-engine.js';
describe('objective-driven orchestration',()=>{
 it('classifies objectives',()=>{expect(classifyObjective('qualify this prospect and present the best offer')).toBe('CLIENT_REVENUE');expect(classifyObjective('increase revenue and close more sales')).toBe('REVENUE_GROWTH');});
 it('composes existing intelligence in dependency order',()=>{const p=planObjective({objective:'qualify this prospect and present the best offer',prospectId:'p1'});expect(p.steps.map(s=>s.tool)).toEqual(['client.intelligence','client.whatsapp_presentation','revenue.intelligence','quality.verify']);expect(p.steps[1].dependsOn).toContain(p.steps[0].id);expect(p.steps[3].dependsOn).toEqual(p.steps.slice(0,3).map(s=>s.id));expect(validateObjectivePlan(p).ok).toBe(true);});
 it('rejects unsupported tools',()=>{const p=planObjective({objective:'analyze the business'});expect(validateObjectivePlan({...p,steps:[{...p.steps[0],tool:'invented.tool'}]}).ok).toBe(false);});
});
describe('specialist objective execution',()=>{
 it('creates a local speculative website sample through the registered website specialist',async()=>{
  const { runObjective } = await import('../../orchestration/objective-engine.js');
  const plan=planObjective({objective:'Build a responsive website for a boutique hotel',businessName:'Sample Hotel'});
  expect(plan.steps[0].tool).toBe('website.generate');
  expect(plan.steps[0].agentId).toBe('specialist_website');
  const result=await runObjective({plan});
  expect(result.status).toBe('COMPLETED');
  expect(result.results[0].result.previewPath).toBeTruthy();
  expect(result.results[0].result.status).toBe('SPECULATIVE_SAMPLE');
  expect(result.externalSideEffect).toBe(false);
  expect(result.qualityGate.status).toBe('PASSED');
 });
 it('creates and validates a creative brief without rendering or publishing',async()=>{
  const { runObjective } = await import('../../orchestration/objective-engine.js');
  const plan=planObjective({objective:'Create a brand identity and logo design for a coffee shop',businessName:'Sample Coffee'});
  expect(plan.steps[0].tool).toBe('creative.create');
  const result=await runObjective({plan});
  expect(result.status).toBe('COMPLETED');
  expect(result.results[0].result.validation.passed).toBe(true);
  expect(result.results[0].result.rendered).toBe(false);
  expect(result.results[0].result.published).toBe(false);
  expect(result.qualityGate.status).toBe('PASSED');
 });
 it('reports failures and blocked dependencies as failures, not as human approval',async()=>{
  const { runObjective } = await import('../../orchestration/objective-engine.js');
  const { createAgentRegistry } = await import('../../orchestration/agent-registry.js');
  const registry=createAgentRegistry([{
   id:'client_specialist',capabilities:['client_intelligence'],allowedTools:['client.intelligence'],
   handlers:{'client.intelligence':async()=>({ok:false,error:'synthetic test failure'})},
  },{
   id:'presentation_specialist',capabilities:['presentation'],allowedTools:['client.whatsapp_presentation'],
   handlers:{'client.whatsapp_presentation':async()=>({ok:true})},
  },{
   id:'revenue_specialist',capabilities:['revenue_intelligence'],allowedTools:['revenue.intelligence'],
   handlers:{'revenue.intelligence':async()=>({ok:true})},
  }]);
  const result=await runObjective({objective:'qualify this client',prospectId:'p-test'}, {registry});
  expect(result.status).toBe('FAILED');
  expect(result.requiresHumanApproval).toBe(false);
  expect(result.failedSteps).toBe(1);
  expect(result.blockedSteps).toBeGreaterThan(0);
 });
});

it('pauses at a specialist approval gate and resumes only after explicit approval',async()=>{
 const { runObjective } = await import('../../orchestration/objective-engine.js');
 const { createAgentRegistry } = await import('../../orchestration/agent-registry.js');
 const registry=createAgentRegistry([{
  id:'client_specialist',capabilities:['client_intelligence'],allowedTools:['client.intelligence'],
  requiresApprovalFor:['client.intelligence'],
  handlers:{'client.intelligence':async()=>({ok:true,client:{id:'p-test'}})},
 },{
  id:'presentation_specialist',capabilities:['presentation'],allowedTools:['client.whatsapp_presentation'],
  handlers:{'client.whatsapp_presentation':async()=>({ok:true,presentation:{id:'pres-test'}})},
 },{
  id:'revenue_specialist',capabilities:['revenue_intelligence'],allowedTools:['revenue.intelligence'],
  handlers:{'revenue.intelligence':async()=>({ok:true,report:{total:12}})},
 }]);
 const plan=planObjective({objective:'qualify this client and prepare a presentation',prospectId:'p-test'});
 const paused=await runObjective({plan},{registry});
 expect(paused.status).toBe('AWAITING_APPROVAL');
 expect(paused.awaitingApprovalSteps).toBe(1);
 const resumeFrom={plan:paused.plan,tasks:paused.results.map((item)=>({id:item.stepId,status:item.status,attempts:item.attempts,result:item.result,error:item.error,agentId:item.agentId}))};
 const resumed=await runObjective({resumeFrom,approvedStepIds:[plan.steps[0].id]},{registry});
 expect(resumed.status).toBe('COMPLETED');
 expect(resumed.completedSteps).toBe(4);
 expect(resumed.qualityGate.status).toBe('PASSED');
});


describe('independent objective QA', () => {
  it('rejects missing, empty, and failed dependency artifacts', async () => {
    const { verifyObjectiveDependencies } = await import('../../orchestration/objective-engine.js');
    const result = verifyObjectiveDependencies({
      expectedSteps: [{ id: 'a', tool: 'creative.create' }, { id: 'b', tool: 'website.generate' }],
      dependencies: { a: { ok: false }, b: {} },
    });
    expect(result.passed).toBe(false);
    expect(result.issues).toHaveLength(2);
  });

  it('rejects metadata-only executor wrappers as empty artifacts', async () => {
    const { verifyObjectiveDependencies } = await import('../../orchestration/objective-engine.js');
    const result = verifyObjectiveDependencies({
      expectedSteps: [{ id: 'empty', tool: 'revenue.intelligence' }],
      dependencies: { empty: { agentId: 'specialist_revenue_intelligence', ok: true } },
    });
    expect(result.passed).toBe(false);
    expect(result.issues[0].problems).toContain('result is not a non-empty structured artifact');
  });

  it('requires website preview and a validated non-published creative artifact', async () => {
    const { verifyObjectiveDependencies } = await import('../../orchestration/objective-engine.js');
    const result = verifyObjectiveDependencies({
      expectedSteps: [{ id: 'w', tool: 'website.generate' }, { id: 'c', tool: 'creative.create' }],
      dependencies: {
        w: { status: 'SPECULATIVE_SAMPLE', previewPath: 'samples/site/index.html' },
        c: { project: { id: 'p' }, validation: { passed: true }, rendered: false, published: false },
      },
    });
    expect(result.passed).toBe(true);
    expect(result.verifiedStepCount).toBe(2);
  });
});


describe('model-driven objective planning', () => {
  it('accepts only registered specialist tools and adds a terminal QA gate', () => {
    const plan = buildObjectivePlanFromProposal({
      objective: 'Analyze revenue and identify follow-ups',
      proposedSteps: [
        { id: 'revenue', tool: 'revenue.intelligence', args: { days: 14 }, dependsOn: [], reason: 'Measure recent revenue.' },
        { id: 'radar', tool: 'growth.opportunity_radar', args: { limit: 10 }, dependsOn: ['revenue'], reason: 'Find opportunities from the measured funnel.' },
      ],
    });
    expect(plan.planner).toBe('MODEL_DECOMPOSED_ORCHESTRATOR');
    expect(plan.steps.map((step) => step.tool)).toEqual(['revenue.intelligence', 'growth.opportunity_radar', 'quality.verify']);
    expect(plan.steps[2].dependsOn).toEqual(['revenue', 'radar']);
    expect(validateObjectivePlan(plan).ok).toBe(true);
  });

  it('rejects tools outside the specialist allowlist and cyclic dependencies', () => {
    expect(() => buildObjectivePlanFromProposal({ objective: 'x', proposedSteps: [{ id: 'a', tool: 'browser_shell', args: {}, dependsOn: [] }] })).toThrow(/unsupported tool/);
    expect(() => buildObjectivePlanFromProposal({ objective: 'x', proposedSteps: [
      { id: 'a', tool: 'revenue.intelligence', args: {}, dependsOn: ['b'] },
      { id: 'b', tool: 'growth.opportunity_radar', args: {}, dependsOn: ['a'] },
    ] })).toThrow(/dependency graph/);
  });

  it('uses an injected planner and validates its result before execution', async () => {
    const { runObjective } = await import('../../orchestration/objective-engine.js');
    const { createAgentRegistry } = await import('../../orchestration/agent-registry.js');
    const registry = createAgentRegistry([
      { id: 'revenue_specialist', capabilities: ['revenue_intelligence'], allowedTools: ['revenue.intelligence'], handlers: { 'revenue.intelligence': async () => ({ ok: true, report: { total: 12 } }) } },
      { id: 'qa_specialist', capabilities: ['qa'], allowedTools: ['quality.verify'], handlers: { 'quality.verify': async (args, context) => {
        const { verifyObjectiveDependencies } = await import('../../orchestration/objective-engine.js');
        return verifyObjectiveDependencies({ expectedSteps: args.expectedSteps, dependencies: context.dependencies });
      } } },
    ]);
    const recordedEpisodes = [];
    const memoryStore = {
      recallEpisodes: ({ objective }) => [{ id: 'prior-revenue', objective, status: 'COMPLETED', qualityStatus: 'PASSED', toolSequence: ['revenue.intelligence:success'] }],
      recordEpisode: (episode) => { recordedEpisodes.push(episode); return episode; },
    };
    const result = await runObjective({ objective: 'Review recent revenue' }, {
      registry,
      memoryStore,
      planGenerator: async ({ availableSteps, memory }) => {
        expect(availableSteps.some((step) => step.tool === 'revenue.intelligence')).toBe(true);
        expect(memory).toHaveLength(1);
        expect(memory[0].id).toBe('prior-revenue');
        return { steps: [{ id: 'revenue', tool: 'revenue.intelligence', args: { days: 7 }, dependsOn: [], reason: 'Synthetic planning test.' }] };
      },
    });
    expect(result.plan.planner).toBe('MODEL_DECOMPOSED_ORCHESTRATOR');
    expect(result.status).toBe('COMPLETED');
    expect(result.qualityGate.status).toBe('PASSED');
    expect(result.memory.persisted).toBe(true);
    expect(result.memory.recalledEpisodes).toBe(1);
    expect(recordedEpisodes).toHaveLength(1);
    expect(recordedEpisodes[0].qualityStatus).toBe('PASSED');
  });
});


describe('dynamic objective specialist composition', () => {
  it('spawns a missing specialist from a trusted tool catalog and retires it after execution', async () => {
    const { runObjective } = await import('../../orchestration/objective-engine.js');
    const { createAgentRegistry } = await import('../../orchestration/agent-registry.js');
    const { createSpecialistFactory } = await import('../../orchestration/specialist-factory.js');
    const registry = createAgentRegistry([]);
    const factory = createSpecialistFactory({
      registry,
      toolCatalog: [{
        tool: 'revenue.intelligence',
        handler: async ({ days }) => ({ ok: true, report: { days, total: 42 } }),
        requiresApproval: false,
      }],
    });
    const { buildObjectivePlanFromProposal } = await import('../../orchestration/objective-engine.js');
    const plan = buildObjectivePlanFromProposal({
      objective: 'Review revenue performance',
      proposedSteps: [{
        id: 'revenue',
        tool: 'revenue.intelligence',
        args: { days: 7 },
        dependsOn: [],
        reason: 'Generate a synthetic revenue report.',
      }],
      registry,
      specialistFactory: factory,
    });
    const dynamicId = plan.steps[0].agentId;
    expect(dynamicId).toMatch(/^dynamic_/);
    expect(registry.resolve({ capability: 'revenue_intelligence', tool: 'revenue.intelligence' })).toBe(dynamicId);

    const result = await runObjective({ plan }, { registry, specialistFactory: factory, disableMemory: true });
    expect(result.status).toBe('COMPLETED');
    expect(result.results.find((item) => item.tool === 'revenue.intelligence').result.report.total).toBe(42);
    expect(result.qualityGate.status).toBe('PASSED');
    expect(result.plan.dynamicSpecialists).toContain(dynamicId);

    factory.dispose();
    expect(registry.get(dynamicId)).toBeNull();
  });
});


describe('objective completion requires a passing independent quality gate', () => {
  it('does not report COMPLETED when a successful specialist returns an empty artifact', async () => {
    const { runObjective, buildObjectivePlanFromProposal } = await import('../../orchestration/objective-engine.js');
    const { createAgentRegistry } = await import('../../orchestration/agent-registry.js');
    const registry = createAgentRegistry([{
      id: 'empty_artifact_specialist',
      capabilities: ['revenue_intelligence'],
      allowedTools: ['revenue.intelligence'],
      handlers: { 'revenue.intelligence': async () => ({}) },
    }]);
    const plan = buildObjectivePlanFromProposal({
      objective: 'Review revenue performance',
      registry,
      proposedSteps: [{
        id: 'revenue',
        tool: 'revenue.intelligence',
        args: { days: 7 },
        dependsOn: [],
        reason: 'Produce a structured revenue artifact.',
      }],
    });
    const result = await runObjective({ plan }, { registry, disableMemory: true });
    expect(result.results.find((item) => item.tool === 'revenue.intelligence').status).toBe('success');
    expect(result.qualityGate.status).toBe('FAILED');
    expect(result.status).toBe('FAILED');
    expect(result.ok).toBe(false);
  });
});
