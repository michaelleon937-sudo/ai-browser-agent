import { describe,it,expect } from 'vitest';
import { classifyObjective,planObjective,validateObjectivePlan } from '../../orchestration/objective-engine.js';
describe('objective-driven orchestration',()=>{
 it('classifies objectives',()=>{expect(classifyObjective('qualify this prospect and present the best offer')).toBe('CLIENT_REVENUE');expect(classifyObjective('increase revenue and close more sales')).toBe('REVENUE_GROWTH');});
 it('composes existing intelligence in dependency order',()=>{const p=planObjective({objective:'qualify this prospect and present the best offer',prospectId:'p1'});expect(p.steps.map(s=>s.tool)).toEqual(['client.intelligence','client.whatsapp_presentation','revenue.intelligence']);expect(p.steps[1].dependsOn).toContain(p.steps[0].id);expect(validateObjectivePlan(p).ok).toBe(true);});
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
  handlers:{'revenue.intelligence':async()=>({ok:true})},
 }]);
 const plan=planObjective({objective:'qualify this client and prepare a presentation',prospectId:'p-test'});
 const paused=await runObjective({plan},{registry});
 expect(paused.status).toBe('AWAITING_APPROVAL');
 expect(paused.awaitingApprovalSteps).toBe(1);
 const resumeFrom={plan:paused.plan,tasks:paused.results.map((item)=>({id:item.stepId,status:item.status,attempts:item.attempts,result:item.result,error:item.error,agentId:item.agentId}))};
 const resumed=await runObjective({resumeFrom,approvedStepIds:[plan.steps[0].id]},{registry});
 expect(resumed.status).toBe('COMPLETED');
 expect(resumed.completedSteps).toBe(3);
});
