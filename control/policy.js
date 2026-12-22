// control/policy.js
// Deny-by-default Control policy. Forbidden actions are never registered.

export const FORBIDDEN_TOOLS = Object.freeze([
  'outreach.send', 'outreach.send_email', 'email.send', 'dm.send', 'application.submit', 'tender.submit', 'payment.charge', 'purchase.create',
  'money.spend', 'production.delete', 'production.database.delete', 'production.volume.delete', 'approval.bypass', 'github.modify_master', 'render.deploy_production',
]);

export const ALLOWED_TOOLS = Object.freeze([
  'agent.create_task', 'agent.run_task', 'agent.get_task', 'agent.get_run', 'agent.get_logs', 'agent.retry_run', 'agent.health_check', 'browser.open',
  'browser.inspect', 'browser.screenshot', 'browser.extract', 'browser.click', 'browser.type', 'github.inspect_repository', 'github.read_file', 'github.run_tests',
  'github.get_test_results', 'github.modify_file', 'render.get_status', 'render.get_logs', 'render.get_deployments', 'render.deploy', 'repair.start', 'repair.get',
  'repair.advance', 'outreach.list', 'outreach.get', 'outreach.list_pending', 'outreach.approve', 'outreach.deny', 'outreach.send_approved', 'crm.find_company',
  'crm.find_contact', 'crm.find_conversation', 'crm.get_conversation', 'crm.list_messages', 'crm.ingest_message', 'crm.list_companies', 'crm.get_company', 'crm.list_contacts',
  'crm.get_contact', 'crm.list_conversations', 'crm.get_client_memory', 'crm.update_client_memory', 'crm.get_next_action', 'crm.link_prospect_to_client', 'crm.refresh_conversation', 'crm.qualify_prospect',
  'crm.mark_customer', 'crm.draft_reply', 'crm.create_invoice', 'crm.get_invoice', 'crm.list_invoices', 'crm.approve_invoice', 'crm.send_invoice', 'payment.create',
  'payment.get', 'payment.verify', 'payment.list', 'payment.handle_webhook', 'project.create', 'project.get', 'project.start', 'project.update',
  'project.complete', 'project.deliver', 'bi.get_relationship', 'bi.evaluate_relationship', 'bi.get_timeline', 'bi.record_timeline_event', 'bi.generate_followups', 'bi.list_followups',
  'bi.resolve_followup', 'bi.get_revenue', 'bi.detect_dormant', 'bi.detect_repeat_business', 'bi.link_opportunity_client', 'bi.assess_readiness', 'bi.get_client_intelligence', 'bi.query',
  'bi.analyst_brief', 'commercial.create_quote', 'commercial.get_quote', 'commercial.list_quotes', 'commercial.approve_quote', 'commercial.send_quote', 'commercial.accept_quote', 'commercial.convert_quote',
  'commercial.list_ledger', 'commercial.issue_receipt', 'commercial.list_receipts', 'commercial.generate_reminders', 'commercial.list_reminders', 'commercial.request_refund', 'commercial.approve_refund', 'commercial.process_refund',
  'commercial.reconcile_payment', 'commercial.reconcile_invoice', 'commercial.payment_state', 'website.generate', 'website.create_project', 'website.request_revision', 'website.apply_revision', 'website.qa',
  'website.self_repair', 'website.approve', 'website.prepare_production', 'website.delivery_manifest', 'website.create_design_spec', 'website.preview', 'website.revise', 'website.visual_qa',
  'website.prepare_deployment', 'website.deploy', 'website.rollback', 'website.status', 'website.delivery', 'website.open_review', 'website.review_comment', 'website.review_decision',
  'website.compare_versions', 'website.prepare_delivery', 'website.variations', 'website.capabilities', 'client_delivery.prepare', 'client_delivery.get', 'client_delivery.list', 'client_delivery.approve',
  'client_delivery.deny', 'client_delivery.send_approved', 'client_delivery.artifact_status', 'creative.capabilities', 'creative.preflight', 'creative.plan', 'creative.render', 'supervisor.classify',
  'supervisor.plan', 'supervisor.run_journey', 'supervisor.capabilities', 'growth.revenue_hunter', 'growth.autopilot', 'growth.opportunity_radar', 'growth.follow_ups', 'growth.customer_memory',
  'growth.campaign_blueprint', 'growth.campaign_task', 'client.intelligence', 'client.qualify', 'client.whatsapp_presentation', 'revenue.intelligence', 'crm.integration_register', 'crm.integration_list',
  'crm.sync_queue', 'crm.customer_360', 'autopilot.loop_create', 'autopilot.loop_get', 'autopilot.loop_list', 'autopilot.loop_checkpoint', 'autopilot.loop_record_outcome', 'autopilot.loop_checkpoints',
  'composio.status', 'composio.hubspot.search_contacts', 'composio.hubspot.create_contact', 'composio.hubspot.update_contact', 'composio.hubspot.read_contact', 'composio.calendar.create_event', 'composio.calendar.get_event', 'composio.calendar.patch_event',
  'composio.calendar.delete_event', 'composio.xero.create_draft_invoice', 'composio.xero.get_invoice', 'fleet.status', 'fleet.list', 'fleet.get', 'fleet.count', 'fleet.plan',
  'fleet.continuous', 'fleet.boot', 'fleet.health', 'fleet.evaluate', 'fleet.intelligence', 'fleet.memory', 'fleet.tick', 'fleet.recommend',
  'swarm.plan', 'swarm.debate', 'swarm.path', 'swarm.messages', 'swarm.scratchpad', 'learn.trajectories', 'learn.suggest_pattern', 'learn.record_trajectory',
  'learn.strategy', 'learn.calibrate', 'learn.recover', 'learn.failures', 'obs.dashboard', 'obs.trace', 'obs.evaluate', 'obs.evaluations',
  'obs.cost', 'obs.replay', 'domain.tenders.list', 'domain.tenders.save', 'domain.tenders.get', 'domain.tenders.search', 'domain.tenders.eligibility', 'domain.tenders.proposal_outline',
  'domain.mobile_money.providers', 'domain.mobile_money.instructions', 'domain.mobile_money.detect', 'domain.language.detect', 'domain.language.shell', 'domain.graph.upsert', 'domain.graph.link', 'domain.graph.neighbors',
  'domain.graph.search', 'domain.regulatory.list', 'domain.regulatory.save', 'domain.regulatory.search', 'domain.regulatory.impact', 'cloudflare.architecture', 'cloudflare.vector.query', 'cloudflare.vector.upsert',
  'cloudflare.queue.tick', 'safety.permissions', 'safety.policy_check', 'safety.dry_run', 'safety.kill', 'safety.revive', 'safety.killed', 'safety.circuit',
  'safety.audit', 'sdk.create_agent', 'sdk.list_agents', 'sdk.remove_agent', 'sdk.tool_schemas', 'miracle.twin.get', 'miracle.twin.update', 'miracle.twin.nba',
  'miracle.twin.list', 'miracle.twin.search', 'miracle.radar.run', 'miracle.radar.list', 'miracle.auto_proposal', 'miracle.heal_browser', 'miracle.route_model', 'agent.update_task',
  'agent.list_tasks', 'agent.cancel_task', 'github.create_repair_branch', 'github.create_pull_request', 'supervisor.execute_objective', 'supervisor.research', 'supervisor.research.status', 'miracle.radar.ingest',
  'miracle.twin.sync_batch', 'miracle.radar.ingest_batch',
]);

export const MUTATING_TOOLS = new Set([
  'agent.create_task', 'agent.run_task', 'agent.retry_run', 'browser.open', 'browser.click', 'browser.type', 'github.run_tests', 'github.modify_file',
  'render.deploy', 'repair.start', 'repair.advance', 'outreach.approve', 'outreach.deny', 'outreach.send_approved', 'crm.ingest_message', 'crm.update_client_memory',
  'crm.link_prospect_to_client', 'crm.refresh_conversation', 'crm.qualify_prospect', 'crm.mark_customer', 'crm.draft_reply', 'crm.create_invoice', 'crm.approve_invoice', 'crm.send_invoice',
  'payment.create', 'payment.verify', 'payment.handle_webhook', 'project.create', 'project.start', 'project.update', 'project.complete', 'project.deliver',
  'bi.evaluate_relationship', 'bi.record_timeline_event', 'bi.generate_followups', 'bi.resolve_followup', 'bi.link_opportunity_client', 'commercial.create_quote', 'commercial.approve_quote', 'commercial.send_quote',
  'commercial.accept_quote', 'commercial.convert_quote', 'commercial.issue_receipt', 'commercial.generate_reminders', 'commercial.request_refund', 'commercial.approve_refund', 'commercial.process_refund', 'client_delivery.prepare',
  'client_delivery.approve', 'client_delivery.deny', 'client_delivery.send_approved', 'website.create_project', 'website.request_revision', 'website.apply_revision', 'website.self_repair', 'website.approve',
  'website.prepare_production', 'website.revise', 'website.deploy', 'website.rollback', 'website.prepare_deployment', 'website.open_review', 'website.review_comment', 'website.review_decision',
  'creative.render', 'supervisor.run_journey', 'growth.revenue_hunter', 'growth.autopilot', 'growth.opportunity_radar', 'growth.campaign_task', 'crm.integration_register', 'crm.sync_queue',
  'autopilot.loop_create', 'autopilot.loop_checkpoint', 'autopilot.loop_record_outcome', 'composio.hubspot.create_contact', 'composio.hubspot.update_contact', 'composio.calendar.create_event', 'composio.calendar.patch_event', 'composio.calendar.delete_event',
  'composio.xero.create_draft_invoice', 'fleet.boot', 'fleet.tick', 'swarm.plan', 'swarm.debate', 'learn.record_trajectory', 'learn.strategy', 'learn.calibrate',
  'learn.recover', 'obs.evaluate', 'obs.cost', 'domain.tenders.save', 'domain.graph.upsert', 'domain.graph.link', 'domain.regulatory.save', 'cloudflare.vector.upsert',
  'cloudflare.queue.tick', 'safety.kill', 'safety.revive', 'sdk.create_agent', 'sdk.remove_agent', 'miracle.twin.update', 'miracle.radar.run', 'miracle.auto_proposal',
  'agent.update_task', 'agent.cancel_task', 'github.create_repair_branch', 'github.create_pull_request', 'supervisor.execute_objective', 'supervisor.research', 'miracle.radar.ingest', 'miracle.twin.sync_batch',
  'miracle.radar.ingest_batch',
]);

export const TOOLS_REQUIRING_APPROVAL = new Set([
  'crm.send_invoice', 'project.start', 'browser.click', 'browser.type', 'github.modify_file', 'render.deploy', 'outreach.approve', 'outreach.deny', 'outreach.send_approved',
  'commercial.send_quote', 'commercial.convert_quote', 'commercial.approve_refund', 'commercial.process_refund', 'client_delivery.approve', 'client_delivery.deny', 'client_delivery.send_approved', 'website.approve', 'website.prepare_production',
  'website.prepare_deployment', 'website.deploy', 'website.rollback', 'creative.render', 'composio.hubspot.create_contact', 'composio.hubspot.update_contact', 'composio.calendar.create_event', 'composio.calendar.patch_event',
  'composio.calendar.delete_event', 'composio.xero.create_draft_invoice', 'crm.approve_invoice', 'payment.create', 'github.create_repair_branch', 'github.run_tests', 'github.create_pull_request', 'supervisor.execute_objective',
  'fleet.boot', 'fleet.tick', 'safety.revive', 'supervisor.run_journey',
]);

const BLOCKED_HOST_HINTS=['checkout','pay.','payments','stripe.com','paypal.com','squareup.com','adyen.com'];
export function isForbiddenTool(name){return FORBIDDEN_TOOLS.includes(String(name||''));}
export function isAllowedTool(name){return ALLOWED_TOOLS.includes(String(name||''));}
export function isMutatingTool(name){return MUTATING_TOOLS.has(String(name||''));}
export function requiresApproval(name){return TOOLS_REQUIRING_APPROVAL.has(String(name||''));}

export function evaluatePolicy({toolName,args={},approvalVerified=false}={}) {
  const name=String(toolName||'');
  if(!name)return{allow:false,status:400,reason:'tool name required'};
  if(isForbiddenTool(name))return{allow:false,status:403,reason:`Tool "${name}" is forbidden and is not registered`};
  if(!isAllowedTool(name))return{allow:false,status:403,reason:`Tool "${name}" is not registered`};

  if (TOOLS_REQUIRING_APPROVAL.has(name) && approvalVerified !== true) {
    return { allow:false,status:403,reason:`${name} requires explicit approval (approved=true)` };
  }

  if(name==='github.modify_file'){
    const branch=String(args.branch||'');
    if(!branch.startsWith('repair/'))return{allow:false,status:403,reason:'github.modify_file may only target repair/* branches'};
    if(branch==='master'||branch==='main')return{allow:false,status:403,reason:'direct default-branch modification is forbidden'};
    if(!approvalVerified)return{allow:false,status:403,reason:'github.modify_file requires explicit approval (approved=true)'};
  }
  if(name==='render.deploy'){
    const target=String(args.target||args.environment||'staging').toLowerCase();
    if(target==='production'||target==='prod')return{allow:false,status:403,reason:'production Render deploy is blocked by default'};
    if(!approvalVerified)return{allow:false,status:403,reason:'render.deploy to staging requires explicit approval (approved=true)'};
  }
  if(name==='creative.render'&&!approvalVerified)return{allow:false,status:403,reason:'creative.render requires explicit approval (approved=true)'};
  if((name==='browser.open'||name==='browser.click'||name==='browser.type')&&args.url){
    const hostCheck=checkBrowserHost(args.url);
    if(!hostCheck.allow)return hostCheck;
  }
  return{allow:true,status:200,reason:'ok'};
}
export function checkBrowserHost(url){
  try{
    const u=new URL(url),host=u.hostname.toLowerCase();
    if(BLOCKED_HOST_HINTS.some(h=>host.includes(h)))return{allow:false,status:403,reason:`host "${host}" is blocked (payment/checkout)`};
    const fromEnv=process.env.CONTROL_BROWSER_ALLOWLIST;
    const allowlist=(fromEnv!=null&&fromEnv!==''?fromEnv:'example.com,github.com,wikipedia.org,tavily.com').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
    if(allowlist.length&&!allowlist.some(d=>host===d||host.endsWith(`.${d}`)))return{allow:false,status:403,reason:`host "${host}" is not on CONTROL_BROWSER_ALLOWLIST`};
    return{allow:true,status:200,reason:'ok'};
  }catch{return{allow:false,status:400,reason:'invalid URL'};}
}
