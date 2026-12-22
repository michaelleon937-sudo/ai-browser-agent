// Least-privilege authorization for signed Nexora tenant tokens.
// Legacy single-tenant installs are handled explicitly by the caller with '*'.
export function requiredCapability(toolName) {
  const name = String(toolName || '');
  if (name.startsWith('fleet.')) return ['fleet.boot', 'fleet.tick'].includes(name) ? 'fleet:operate' : 'fleet:read';
  if (name.startsWith('swarm.')) return 'fleet:orchestrate';
  if (name.startsWith('obs.') || name.startsWith('observability.')) return 'observability:read';
  if (name.startsWith('learn.')) return 'fleet:orchestrate';
  if (name.startsWith('cloudflare.')) return 'fleet:operate';
  if (name.startsWith('sdk.')) return 'fleet:operate';
  if (name.startsWith('safety.')) return ['safety.kill', 'safety.revive'].includes(name) ? 'fleet:safety:operate' : 'fleet:safety:read';
  if (name.startsWith('miracle.twin.')) return name === 'miracle.twin.update' ? 'client_twin:write' : 'client_twin:read';
  if (name.startsWith('miracle.radar.')) return ['miracle.radar.run', 'miracle.radar.ingest'].includes(name) ? 'opportunity:write' : 'opportunity:read';
  if (name === 'miracle.auto_proposal') return 'proposals:create';
  if (name === 'miracle.proposal.get' || name === 'miracle.proposal.list') return 'proposals:read';
  if (name === 'miracle.heal_browser') return 'browser:repair';
  if (name === 'miracle.route_model') return 'model:route';
  if (name.startsWith('domain.')) return /\.(save|upsert|link)$/.test(name) ? 'domain:write' : 'domain:read';
  if (name.startsWith('browser.')) return ['browser.click', 'browser.type'].includes(name) ? 'browser:interact' : 'browser:research';
  if (name.startsWith('outreach.')) return ['outreach.approve', 'outreach.deny', 'outreach.send_approved'].includes(name) ? 'communications:approve' : 'communications:read';
  if (name.startsWith('crm.')) return /\.(create|update|ingest|approve|send|mark|link|refresh|qualify|draft|sync)/.test(name) ? 'crm:write' : 'crm:read';
  if (name.startsWith('composio.')) return /\.(create|update|patch|delete|send|invoice)/.test(name) ? 'integrations:write' : 'integrations:read';
  if (name.startsWith('agent.')) return 'agent:manage';
  if (name.startsWith('supervisor.')) return 'fleet:orchestrate';
  if (name.startsWith('autopilot.')) return 'profit:operate';
  if (name.startsWith('growth.')) return 'growth:operate';
  if (name.startsWith('github.')) return /\.(modify|create|run_tests)/.test(name) ? 'github:write' : 'github:read';
  if (name.startsWith('render.')) return name === 'render.deploy' ? 'deploy:staging' : 'deploy:read';
  if (name.startsWith('website.')) return 'website:manage';
  if (name.startsWith('creative.')) return 'creative:manage';
  if (name.startsWith('payment.')) return 'payments:manage';
  if (name.startsWith('commercial.')) return 'commercial:manage';
  if (name.startsWith('project.')) return 'projects:manage';
  if (name.startsWith('bi.')) return /\.(evaluate|record|generate|resolve|link)/.test(name) ? 'analytics:write' : 'analytics:read';
  if (name.startsWith('client_delivery.')) return 'client_delivery:manage';
  if (name.startsWith('repair.')) return 'repair:manage';
  return 'nexora:execute';
}

export function requiredCapabilities(toolName) {
  const name = String(toolName || '');
  if (name === 'supervisor.research') return ['browser:research', 'fleet:orchestrate'];
  if (name === 'supervisor.research.status') return ['fleet:read'];
  if (name === 'supervisor.run_journey') return ['fleet:orchestrate', 'communications:approve'];
  return [requiredCapability(name)];
}

export function authorizeCapability(toolName, capabilities = []) {
  const required = requiredCapabilities(toolName);
  const granted = new Set(Array.isArray(capabilities) ? capabilities : []);
  const missing = required.filter((capability) => !granted.has('*') && !granted.has(capability));
  return missing.length === 0
    ? { allow: true, requiredCapability: required[0], requiredCapabilities: required, missingCapabilities: [] }
    : { allow: false, requiredCapability: required[0], requiredCapabilities: required, missingCapabilities: missing, reason: `Missing required capability: ${missing.join(', ')}` };
}
