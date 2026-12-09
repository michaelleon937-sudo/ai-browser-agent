import { isIP } from "node:net";
import { lookup as dnsLookup } from "node:dns/promises";

// control/policy.js
// Deny-by-default Control policy. Forbidden actions are never registered.

export const FORBIDDEN_TOOLS = Object.freeze([
  'outreach.send','outreach.send_email','email.send','dm.send','application.submit','tender.submit','payment.charge','purchase.create','money.spend','production.delete','production.database.delete','production.volume.delete','approval.bypass','github.modify_master','render.deploy_production',
]);

export const ALLOWED_TOOLS = Object.freeze([
  'agent.create_task',
  'agent.update_task',
  'agent.list_tasks',
  'agent.run_task',
  'agent.cancel_task',
  'agent.get_task',
  'agent.get_run',
  'agent.get_logs',
  'agent.retry_run',
  'agent.health_check',
  'browser.open',
  'browser.inspect',
  'browser.screenshot',
  'browser.extract',
  'browser.click',
  'browser.type',
  'github.inspect_repository',
  'github.read_file',
  'github.create_repair_branch',
  'github.run_tests',
  'github.get_test_results',
  'github.modify_file',
  'github.create_pull_request',
  'workspace.list_files',
  'workspace.read_file',
  'workspace.search_files',
  'workspace.write_file',
  'workspace.run_check',
  'render.get_status',
  'render.get_logs',
  'render.get_deployments',
  'render.deploy',
  'repair.start',
  'repair.get',
  'repair.advance',
  'outreach.list',
  'outreach.get',
  'outreach.list_pending',
  'outreach.approve',
  'outreach.deny',
  'outreach.send_approved',
  'crm.find_company',
  'crm.find_contact',
  'crm.find_conversation',
  'crm.get_conversation',
  'crm.list_messages',
  'crm.ingest_message',
  'crm.list_companies',
  'crm.get_company',
  'crm.list_contacts',
  'crm.get_contact',
  'crm.list_conversations',
  'crm.get_client_memory',
  'crm.update_client_memory',
  'crm.get_next_action',
  'crm.link_prospect_to_client',
  'crm.refresh_conversation',
  'crm.qualify_prospect',
  'crm.mark_customer',
  'crm.draft_reply',
  'crm.create_invoice',
  'crm.get_invoice',
  'crm.list_invoices',
  'crm.approve_invoice',
  'crm.send_invoice',
  'payment.create',
  'payment.get',
  'payment.verify',
  'payment.list',
  'payment.handle_webhook',
  'project.create',
  'project.get',
  'project.start',
  'project.update',
  'project.complete',
  'project.deliver',
  'bi.get_relationship',
  'bi.evaluate_relationship',
  'bi.get_timeline',
  'bi.record_timeline_event',
  'bi.generate_followups',
  'bi.list_followups',
  'bi.resolve_followup',
  'bi.get_revenue',
  'bi.detect_dormant',
  'bi.detect_repeat_business',
  'bi.link_opportunity_client',
  'bi.assess_readiness',
  'bi.get_client_intelligence',
  'bi.query',
  'bi.analyst_brief',
  'commercial.create_quote',
  'commercial.get_quote',
  'commercial.list_quotes',
  'commercial.approve_quote',
  'commercial.send_quote',
  'commercial.accept_quote',
  'commercial.convert_quote',
  'commercial.list_ledger',
  'commercial.issue_receipt',
  'commercial.list_receipts',
  'commercial.generate_reminders',
  'commercial.list_reminders',
  'commercial.request_refund',
  'commercial.approve_refund',
  'commercial.process_refund',
  'commercial.reconcile_payment',
  'commercial.reconcile_invoice',
  'commercial.payment_state',
  'website.generate',
  'website.create_project',
  'website.request_revision',
  'website.apply_revision',
  'website.qa',
  'website.self_repair',
  'website.approve',
  'website.prepare_production',
  'website.delivery_manifest',
  'website.create_design_spec',
  'website.preview',
  'website.revise',
  'website.visual_qa',
  'website.prepare_deployment',
  'website.deploy',
  'website.rollback',
  'website.status',
  'website.delivery',
  'website.open_review',
  'website.review_comment',
  'website.review_decision',
  'website.compare_versions',
  'website.prepare_delivery',
  'website.variations',
  'website.capabilities',
  'client_delivery.prepare',
  'client_delivery.get',
  'client_delivery.list',
  'client_delivery.approve',
  'client_delivery.deny',
  'client_delivery.send_approved',
  'client_delivery.artifact_status',
  'creative.capabilities',
  'creative.preflight',
  'creative.plan',
  'creative.render',
  'supervisor.classify',
  'supervisor.plan',
  'supervisor.run_journey',
  'supervisor.execute_objective',
  'supervisor.capabilities',
  'growth.revenue_hunter',
  'growth.autopilot',
  'growth.opportunity_radar',
  'growth.follow_ups',
  'growth.customer_memory',
  'growth.campaign_blueprint',
  'growth.campaign_task',
  'client.intelligence',
  'client.qualify',
  'client.whatsapp_presentation',
  'revenue.intelligence',
  'crm.integration_register',
  'crm.integration_list',
  'crm.sync_queue',
  'crm.customer_360',
  'autopilot.loop_create',
  'autopilot.loop_get',
  'autopilot.loop_list',
  'autopilot.loop_checkpoint',
  'autopilot.loop_record_outcome',
  'autopilot.loop_checkpoints',
  'composio.status',
  'composio.hubspot.search_contacts',
  'composio.hubspot.create_contact',
  'composio.hubspot.update_contact',
  'composio.hubspot.read_contact',
  'composio.calendar.create_event',
  'composio.calendar.get_event',
  'composio.calendar.patch_event',
  'composio.calendar.delete_event',
  'composio.xero.create_draft_invoice',
  'composio.xero.get_invoice',
  'agent.message_send',
  'agent.message_inbox',
  'agent.message_outbox',
  'agent.message_ack',
]);

export const MUTATING_TOOLS = new Set([
  'agent.create_task',
  'agent.update_task',
  'agent.run_task',
  'agent.cancel_task',
  'agent.retry_run',
  'browser.open',
  'browser.click',
  'browser.type',
  'github.create_repair_branch',
  'github.run_tests',
  'github.modify_file',
  'github.create_pull_request',
  'workspace.write_file',
  'workspace.run_check',
  'render.deploy',
  'repair.start',
  'repair.advance',
  'outreach.approve',
  'outreach.deny',
  'outreach.send_approved',
  'crm.ingest_message',
  'crm.update_client_memory',
  'crm.link_prospect_to_client',
  'crm.refresh_conversation',
  'crm.qualify_prospect',
  'crm.mark_customer',
  'crm.draft_reply',
  'crm.create_invoice',
  'crm.approve_invoice',
  'crm.send_invoice',
  'payment.create',
  'payment.verify',
  'payment.handle_webhook',
  'project.create',
  'project.start',
  'project.update',
  'project.complete',
  'project.deliver',
  'bi.evaluate_relationship',
  'bi.record_timeline_event',
  'bi.generate_followups',
  'bi.resolve_followup',
  'bi.link_opportunity_client',
  'commercial.create_quote',
  'commercial.approve_quote',
  'commercial.send_quote',
  'commercial.accept_quote',
  'commercial.convert_quote',
  'commercial.issue_receipt',
  'commercial.generate_reminders',
  'commercial.request_refund',
  'commercial.approve_refund',
  'commercial.process_refund',
  'client_delivery.prepare',
  'client_delivery.approve',
  'client_delivery.deny',
  'client_delivery.send_approved',
  'website.create_project',
  'website.request_revision',
  'website.apply_revision',
  'website.self_repair',
  'website.approve',
  'website.prepare_production',
  'website.revise',
  'website.deploy',
  'website.rollback',
  'website.prepare_deployment',
  'website.open_review',
  'website.review_comment',
  'website.review_decision',
  'creative.render',
  'supervisor.run_journey',
  'supervisor.execute_objective',
  'growth.revenue_hunter',
  'growth.autopilot',
  'growth.opportunity_radar',
  'growth.campaign_task',
  'crm.integration_register',
  'crm.sync_queue',
  'autopilot.loop_create',
  'autopilot.loop_checkpoint',
  'autopilot.loop_record_outcome',
  'composio.hubspot.create_contact',
  'composio.hubspot.update_contact',
  'composio.calendar.create_event',
  'composio.calendar.patch_event',
  'composio.calendar.delete_event',
  'composio.xero.create_draft_invoice',
  'agent.message_send',
  'agent.message_ack',
]);

export const TOOLS_REQUIRING_APPROVAL = new Set(['crm.send_invoice','crm.approve_invoice','payment.create','project.start','browser.click','browser.type','github.create_repair_branch','github.run_tests','github.modify_file','github.create_pull_request','render.deploy','outreach.approve','outreach.send_approved','commercial.send_quote','commercial.convert_quote','commercial.approve_refund','commercial.process_refund','client_delivery.approve','client_delivery.send_approved','website.approve','website.prepare_production','website.prepare_deployment','website.deploy','website.rollback','creative.render','supervisor.execute_objective','workspace.write_file','workspace.run_check','composio.hubspot.create_contact','composio.hubspot.update_contact','composio.calendar.create_event','composio.calendar.patch_event','composio.calendar.delete_event','composio.xero.create_draft_invoice']);

const BLOCKED_HOST_HINTS=['checkout','pay.','payments','stripe.com','paypal.com','squareup.com','adyen.com'];
export function isForbiddenTool(name){return FORBIDDEN_TOOLS.includes(String(name||''));}
export function isAllowedTool(name){return ALLOWED_TOOLS.includes(String(name||''));}
export function isMutatingTool(name){return MUTATING_TOOLS.has(String(name||''));}
export function requiresApproval(name){return TOOLS_REQUIRING_APPROVAL.has(String(name||''));}

export function evaluatePolicy({toolName,args={}}={}) {
  const name=String(toolName||'');
  if(!name)return{allow:false,status:400,reason:'tool name required'};
  if(isForbiddenTool(name))return{allow:false,status:403,reason:`Tool \"${name}\" is forbidden and is not registered`};
  if(!isAllowedTool(name))return{allow:false,status:403,reason:`Tool \"${name}\" is not registered`};

  if (TOOLS_REQUIRING_APPROVAL.has(name) && args.approved !== true) {
    return { allow:false,status:403,reason:`${name} requires explicit approval (approved=true)` };
  }

  if(name==='github.modify_file'){
    const branch=String(args.branch||'');
    if(!branch.startsWith('repair/'))return{allow:false,status:403,reason:'github.modify_file may only target repair/* branches'};
    if(branch==='master'||branch==='main')return{allow:false,status:403,reason:'direct default-branch modification is forbidden'};
    if(!args.approved)return{allow:false,status:403,reason:'github.modify_file requires explicit approval (approved=true)'};
  }
  if(name==='render.deploy'){
    const target=String(args.target||args.environment||'staging').toLowerCase();
    if(target==='production'||target==='prod')return{allow:false,status:403,reason:'production Render deploy is blocked by default'};
    if(!args.approved)return{allow:false,status:403,reason:'render.deploy to staging requires explicit approval (approved=true)'};
  }
  if(name==='creative.render'&&!args.approved)return{allow:false,status:403,reason:'creative.render requires explicit approval (approved=true)'};
  if((name==='browser.open'||name==='browser.click'||name==='browser.type')&&args.url){
    const hostCheck=checkBrowserHost(args.url);
    if(!hostCheck.allow)return hostCheck;
  }
  return{allow:true,status:200,reason:'ok'};
}
function isBlockedIpv4(host) {
  const [a, b, c, d] = host.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99) || (b === 31 && c === 196) || (b === 52 && c === 193) || (b === 175 && c === 48))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113) ||
    (a === 255 && b === 255 && c === 255 && d === 255);
}

function isBlockedIpv6(host) {
  const value = host.toLowerCase();
  if (value === '::' || value === '::1' || value.startsWith('::ffff:')) return true;
  if (value.startsWith('fc') || value.startsWith('fd') || /^fe[89ab]/.test(value) || value.startsWith('ff')) return true;
  if (value.startsWith('2001:db8:') || value.startsWith('2002:') || value.startsWith('64:ff9b:1:')) return true;
  const firstHextet = Number.parseInt(value.split(':')[0] || '0', 16);
  return firstHextet < 0x2000 || firstHextet > 0x3fff;
}

function isLoopbackTestTarget(host) {
  return process.env.NODE_ENV === 'test' &&
    process.env.CONTROL_BROWSER_ALLOW_LOOPBACK_TEST_TARGETS === 'true' &&
    (host === '127.0.0.1' || host === '::1');
}

function isBlockedHostname(host) {
  const value = host.toLowerCase().replace(/\.$/, '');
  return value === 'localhost' ||
    ['.localhost', '.local', '.internal', '.test', '.invalid', '.example', '.home.arpa', '.onion'].some(suffix => value.endsWith(suffix));
}

/**
 * Validate a browser target. `requireAllowlist:false` is only for public
 * subresources; private/local targets and blocked payment hosts remain denied.
 */
export function checkBrowserHost(url, { requireAllowlist = true } = {}) {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
    const loopbackTestTarget = isLoopbackTestTarget(host);
    if (!['http:', 'https:'].includes(u.protocol)) return { allow:false, status:400, reason:'only HTTP(S) browser targets are allowed' };
    if (u.username || u.password) return { allow:false, status:400, reason:'URL credentials are not allowed' };
    if (!loopbackTestTarget && u.port && u.port !== (u.protocol === 'https:' ? '443' : '80')) return { allow:false, status:400, reason:'non-standard browser ports are not allowed' };
    if (!loopbackTestTarget && isBlockedHostname(host)) return { allow:false, status:403, reason:`host \"${host}\" is local or reserved` };
    const ipVersion = isIP(host);
    if (!loopbackTestTarget && ((ipVersion === 4 && isBlockedIpv4(host)) || (ipVersion === 6 && isBlockedIpv6(host)))) {
      return { allow:false, status:403, reason:`host \"${host}\" resolves to a non-public IP range` };
    }
    if (BLOCKED_HOST_HINTS.some(h => host.includes(h))) return { allow:false, status:403, reason:`host \"${host}\" is blocked (payment/checkout)` };
    const fromEnv = process.env.CONTROL_BROWSER_ALLOWLIST;
    const allowlist = (fromEnv != null && fromEnv !== '' ? fromEnv : 'example.com,github.com,wikipedia.org,tavily.com').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    if (requireAllowlist && allowlist.length && !allowlist.some(d => host === d || host.endsWith(`.${d}`))) {
      return { allow:false, status:403, reason:`host \"${host}\" is not on CONTROL_BROWSER_ALLOWLIST` };
    }
    return { allow:true, status:200, reason:'ok' };
  } catch {
    return { allow:false, status:400, reason:'invalid URL' };
  }
}


/**
 * Validate the URL and resolve its hostname before Chromium requests it.
 * Reject any private/reserved answer (including mixed public/private DNS) and
 * fail closed when DNS cannot be resolved. `lookupHost` is injectable for tests.
 */
export async function checkBrowserRequest(url, { requireAllowlist = true, lookupHost = dnsLookup } = {}) {
  const decision = checkBrowserHost(url, { requireAllowlist });
  if (!decision.allow) return decision;
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
    if (isIP(host)) return decision;
    const addresses = await lookupHost(host, { all: true, verbatim: true });
    if (!Array.isArray(addresses) || addresses.length === 0) {
      return { allow:false, status:403, reason:'hostname did not resolve to a public address' };
    }
    for (const record of addresses) {
      const address = String(record?.address || '').toLowerCase();
      const version = isIP(address);
      if (!version || (version === 4 && isBlockedIpv4(address)) || (version === 6 && isBlockedIpv6(address))) {
        return { allow:false, status:403, reason:'hostname resolves to a non-public IP range' };
      }
    }
    return decision;
  } catch {
    return { allow:false, status:403, reason:'hostname could not be safely resolved' };
  }
}
