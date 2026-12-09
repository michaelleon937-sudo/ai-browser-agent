// Runtime registry for bounded specialist execution.
// Agents are capabilities with explicit tool and permission contracts; registering
// a specialist never grants it access to tools outside its allowlist.

const ID_PATTERN = /^[a-z][a-z0-9_-]{1,63}$/;

function normalizeAgent(input = {}) {
  const id = String(input.id || '').trim();
  const capabilities = [...new Set((input.capabilities || []).map((v) => String(v).trim()).filter(Boolean))];
  const allowedTools = [...new Set((input.allowedTools || []).map((v) => String(v).trim()).filter(Boolean))];
  const handlers = input.handlers && typeof input.handlers === 'object' ? { ...input.handlers } : {};
  if (!ID_PATTERN.test(id)) throw new Error('Agent id must be 2-64 lowercase alphanumeric, underscore, or hyphen characters');
  if (!capabilities.length) throw new Error(`Agent ${id} must declare at least one capability`);
  if (!allowedTools.length) throw new Error(`Agent ${id} must declare an explicit tool allowlist`);
  for (const tool of allowedTools) {
    if (typeof handlers[tool] !== 'function') throw new Error(`Agent ${id} has no handler for allowed tool ${tool}`);
  }
  const maxConcurrent = Number(input.maxConcurrent ?? 1);
  if (!Number.isInteger(maxConcurrent) || maxConcurrent < 1 || maxConcurrent > 16) {
    throw new Error(`Agent ${id} maxConcurrent must be an integer from 1 to 16`);
  }
  return Object.freeze({
    id,
    name: String(input.name || id),
    description: String(input.description || ''),
    capabilities: Object.freeze(capabilities),
    allowedTools: Object.freeze(allowedTools),
    deniedTools: Object.freeze([...(input.deniedTools || [])].map(String)),
    requiresApprovalFor: Object.freeze([...(input.requiresApprovalFor || [])].map(String)),
    maxConcurrent,
    ephemeral: input.ephemeral === true,
    handlers: Object.freeze(handlers),
  });
}

export function createAgentRegistry(initialAgents = []) {
  const agents = new Map();
  const active = new Map();

  function register(definition, { replace = false } = {}) {
    const agent = normalizeAgent(definition);
    if (agents.has(agent.id) && !replace) throw new Error(`Agent already registered: ${agent.id}`);
    if (agents.has(agent.id) && (active.get(agent.id) || 0) > 0) throw new Error(`Cannot replace active agent: ${agent.id}`);
    agents.set(agent.id, agent);
    if (!active.has(agent.id)) active.set(agent.id, 0);
    return describe(agent);
  }

  function unregister(id) {
    const agent = agents.get(String(id));
    if (!agent) return false;
    if ((active.get(agent.id) || 0) > 0) throw new Error(`Cannot unregister active agent: ${agent.id}`);
    agents.delete(agent.id);
    active.delete(agent.id);
    return true;
  }

  function get(id) {
    const agent = agents.get(String(id));
    return agent ? describe(agent) : null;
  }

  function list() {
    return [...agents.values()].map(describe).sort((a, b) => a.id.localeCompare(b.id));
  }

  function find({ capability, tool } = {}) {
    return [...agents.values()]
      .filter((agent) => (!capability || agent.capabilities.includes(capability))
        && (!tool || agent.allowedTools.includes(tool)))
      .sort((a, b) => a.id.localeCompare(b.id))
      .map(describe);
  }

  function resolve({ capability, tool } = {}) {
    const match = [...agents.values()]
      .filter((agent) => agent.capabilities.includes(capability) && agent.allowedTools.includes(tool))
      .sort((a, b) => a.id.localeCompare(b.id))[0];
    return match ? match.id : null;
  }

  function authorize(agentId, tool) {
    const agent = agents.get(String(agentId));
    if (!agent) return { allowed: false, reason: 'unknown specialist' };
    if (agent.deniedTools.includes(tool)) return { allowed: false, reason: 'tool explicitly denied' };
    if (!agent.allowedTools.includes(tool)) return { allowed: false, reason: 'tool is outside specialist allowlist' };
    if (typeof agent.handlers[tool] !== 'function') return { allowed: false, reason: 'tool handler unavailable' };
    if ((active.get(agent.id) || 0) >= agent.maxConcurrent) return { allowed: false, reason: 'specialist concurrency limit reached', retryable: true };
    return { allowed: true, requiresApproval: agent.requiresApprovalFor.includes(tool) };
  }

  async function execute(agentId, tool, args = {}, context = {}) {
    const agent = agents.get(String(agentId));
    const permission = authorize(agentId, tool);
    if (!permission.allowed) {
      const error = new Error(permission.reason);
      error.code = permission.retryable ? 'AGENT_BUSY' : 'AGENT_TOOL_DENIED';
      error.retryable = Boolean(permission.retryable);
      throw error;
    }
    if (permission.requiresApproval && context.approved !== true) {
      const error = new Error(`Explicit human approval is required for ${agent.id}.${tool}`);
      error.code = 'AGENT_APPROVAL_REQUIRED';
      error.requiresHumanApproval = true;
      throw error;
    }
    active.set(agent.id, (active.get(agent.id) || 0) + 1);
    try {
      return await agent.handlers[tool](args, { ...context, agentId: agent.id, requiresApproval: permission.requiresApproval });
    } finally {
      active.set(agent.id, Math.max(0, (active.get(agent.id) || 1) - 1));
    }
  }


  // Internal trusted catalog for composing ephemeral specialists. Handlers are
  // returned only to in-process code; describe/list never expose executable code.
  function getToolCatalog() {
    const catalog = new Map();
    for (const agent of agents.values()) {
      for (const tool of agent.deniedTools) {
        const entry = catalog.get(tool) || {
          tool,
          handlers: new Set(),
          requiresApproval: false,
          sourceAgentIds: new Set(),
          sourceCapabilities: new Set(),
          denied: false,
        };
        entry.denied = true;
        catalog.set(tool, entry);
      }
      for (const tool of agent.allowedTools) {
        const entry = catalog.get(tool) || {
          tool,
          handlers: new Set(),
          requiresApproval: false,
          sourceAgentIds: new Set(),
          sourceCapabilities: new Set(),
          denied: false,
        };
        if (agent.deniedTools.includes(tool)) {
          entry.denied = true;
          catalog.set(tool, entry);
          continue;
        }
        const handler = agent.handlers[tool];
        if (typeof handler !== 'function') continue;
        entry.handlers.add(handler);
        entry.requiresApproval = entry.requiresApproval || agent.requiresApprovalFor.includes(tool);
        entry.sourceAgentIds.add(agent.id);
        for (const capability of agent.capabilities) entry.sourceCapabilities.add(capability);
        catalog.set(tool, entry);
      }
    }
    return [...catalog.values()]
      .map((entry) => ({
        tool: entry.tool,
        handler: entry.handlers.size === 1 ? [...entry.handlers][0] : null,
        ambiguous: entry.handlers.size > 1,
        denied: entry.denied === true,
        requiresApproval: entry.requiresApproval,
        sourceAgentIds: [...entry.sourceAgentIds].sort(),
        sourceCapabilities: [...entry.sourceCapabilities].sort(),
      }))
      .sort((a, b) => a.tool.localeCompare(b.tool));
  }

  // Create a tenant/objective-scoped registry containing only trusted static
  // agents. Ephemeral specialists and their closures never cross run boundaries.
  function fork() {
    const definitions = [...agents.values()]
      .filter((agent) => agent.ephemeral !== true)
      .map((agent) => ({
        id: agent.id,
        name: agent.name,
        description: agent.description,
        capabilities: [...agent.capabilities],
        allowedTools: [...agent.allowedTools],
        deniedTools: [...agent.deniedTools],
        requiresApprovalFor: [...agent.requiresApprovalFor],
        maxConcurrent: agent.maxConcurrent,
        handlers: { ...agent.handlers },
      }));
    return createAgentRegistry(definitions);
  }

  function describe(agent) {
    return {
      id: agent.id,
      name: agent.name,
      description: agent.description,
      capabilities: [...agent.capabilities],
      allowedTools: [...agent.allowedTools],
      deniedTools: [...agent.deniedTools],
      requiresApprovalFor: [...agent.requiresApprovalFor],
      maxConcurrent: agent.maxConcurrent,
      ephemeral: agent.ephemeral === true,
      active: active.get(agent.id) || 0,
    };
  }

  for (const agent of initialAgents) register(agent);
  return Object.freeze({ register, unregister, get, list, find, resolve, authorize, execute, getToolCatalog, fork });
}
