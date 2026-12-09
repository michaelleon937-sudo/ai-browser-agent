// Compose short-lived specialists from trusted, pre-registered tool handlers.
// This module never evaluates or executes model-generated code.
import { randomUUID } from 'node:crypto';

const AGENT_ID_PATTERN = /^[a-z][a-z0-9_-]{1,63}$/;
const CAPABILITY_PATTERN = /^[a-z][a-z0-9_-]{0,63}$/;
const DEFAULT_PROTECTED_TOOLS = new Set(['quality.verify', 'supervisor.capabilities']);

function normalizeCapability(value) {
  const normalized = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return CAPABILITY_PATTERN.test(normalized) ? normalized : '';
}

export function createSpecialistFactory({
  registry,
  toolCatalog,
  protectedTools = [...DEFAULT_PROTECTED_TOOLS],
  maxTools = 8,
} = {}) {
  if (!registry || typeof registry.register !== 'function' ||
      typeof registry.unregister !== 'function' || typeof registry.get !== 'function') {
    throw new Error('A mutable specialist registry is required');
  }
  const trustedCatalog = Array.isArray(toolCatalog)
    ? toolCatalog
    : typeof registry.getToolCatalog === 'function' ? registry.getToolCatalog() : [];
  if (!trustedCatalog.length) throw new Error('A non-empty trusted tool catalog is required');

  const catalog = new Map();
  for (const entry of trustedCatalog) {
    if (!entry || typeof entry.tool !== 'string') continue;
    const existing = catalog.get(entry.tool);
    if (!existing) catalog.set(entry.tool, { ...entry });
    else {
      existing.ambiguous = existing.ambiguous || entry.ambiguous || existing.handler !== entry.handler;
      existing.denied = existing.denied || entry.denied === true;
      existing.requiresApproval = existing.requiresApproval || entry.requiresApproval === true;
      if (existing.handler !== entry.handler) existing.handler = null;
    }
  }

  const protectedSet = new Set(protectedTools.map(String));
  const dynamicIds = new Set();

  function spawn({
    id,
    capability,
    tools,
    name,
    description,
    maxConcurrent = 1,
    requiresApprovalFor = [],
  } = {}) {
    const normalizedCapability = normalizeCapability(capability);
    if (!normalizedCapability) throw new Error('A valid capability is required for a dynamic specialist');
    const requestedTools = [...new Set((Array.isArray(tools) ? tools : []).map((tool) => String(tool).trim()).filter(Boolean))];
    if (!requestedTools.length || requestedTools.length > maxTools) {
      throw new Error('Dynamic specialists require between 1 and ' + maxTools + ' trusted tools');
    }

    const handlers = {};
    const approvalTools = new Set(requiresApprovalFor.map(String));
    for (const tool of requestedTools) {
      if (protectedSet.has(tool)) throw new Error('Protected tool cannot be dynamically assigned: ' + tool);
      const entry = catalog.get(tool);
      if (!entry) throw new Error('Tool is not in the trusted catalog: ' + tool);
      if (entry.denied === true) throw new Error('Tool is denied by the trusted registry: ' + tool);
      if (entry.ambiguous || typeof entry.handler !== 'function') {
        throw new Error('Trusted handler is ambiguous or unavailable for tool: ' + tool);
      }
      handlers[tool] = entry.handler;
      if (entry.requiresApproval === true) approvalTools.add(tool);
    }
    for (const tool of approvalTools) {
      if (!requestedTools.includes(tool)) throw new Error('Approval policy references a tool outside the specialist allowlist');
    }

    const agentId = id == null || String(id).trim() === ''
      ? 'dynamic_' + randomUUID().replace(/-/g, '').slice(0, 16)
      : String(id).trim();
    if (!AGENT_ID_PATTERN.test(agentId)) throw new Error('Invalid dynamic specialist id');

    const profile = registry.register({
      id: agentId,
      name: String(name || (normalizedCapability.replace(/_/g, ' ') + ' specialist')).slice(0, 80),
      description: String(description || ('Ephemeral specialist composed from trusted handlers for ' + requestedTools.join(', '))).slice(0, 500),
      capabilities: [normalizedCapability],
      allowedTools: requestedTools,
      handlers,
      requiresApprovalFor: [...approvalTools],
      maxConcurrent,
      ephemeral: true,
    });
    dynamicIds.add(profile.id);
    return { ...profile, dynamic: true, sourceTools: [...requestedTools] };
  }

  function retire(id) {
    const agentId = String(id);
    if (!dynamicIds.has(agentId)) throw new Error('Only specialists created by this factory can be retired');
    const removed = registry.unregister(agentId);
    if (removed) dynamicIds.delete(agentId);
    return removed;
  }

  function list() {
    return [...dynamicIds].map((id) => registry.get(id)).filter(Boolean);
  }

  function dispose() {
    const errors = [];
    let disposed = 0;
    for (const id of [...dynamicIds]) {
      try {
        if (registry.unregister(id)) disposed += 1;
        dynamicIds.delete(id);
      } catch (error) {
        errors.push({ id, message: String(error?.message || error).slice(0, 200) });
      }
    }
    return { disposed, remaining: [...dynamicIds], errors };
  }

  return Object.freeze({
    spawn,
    retire,
    list,
    isDynamic: (id) => dynamicIds.has(String(id)),
    dispose,
  });
}
