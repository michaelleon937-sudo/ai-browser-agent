// safety/permissions.js
// Capability-based Permissions — each agent only gets its allowed tools.

import { getAgent } from '../agents/registry.js';

/** Global tool → minimum capability required (fallback when agent has no tools list) */
export const TOOL_CAPABILITY_MAP = Object.freeze({
  'browser.open': 'browser',
  'browser.click': 'browser',
  'browser.type': 'browser',
  'browser.inspect': 'browser',
  'browser.extract': 'browser',
  'browser.screenshot': 'browser',
  'web_search': 'research',
  'supervisor.run_journey': 'crm',
  'creative.render': 'creative',
  'website.deploy': 'website',
  'outreach.approve': 'relationship',
  'crm.send_invoice': 'sales',
  'payment.create': 'sales',
});

/**
 * Resolve allowed tools for an agent (from definition.tools or capabilities).
 */
export function getAllowedToolsForAgent(agentId) {
  const agent = getAgent(agentId);
  if (!agent) return [];
  if (Array.isArray(agent.tools) && agent.tools.length) {
    return agent.tools;
  }
  // Derive from capabilities via map (inverse)
  const caps = new Set(agent.capabilities || []);
  const tools = [];
  for (const [tool, cap] of Object.entries(TOOL_CAPABILITY_MAP)) {
    if (caps.has(cap)) tools.push(tool);
  }
  // Orchestrator gets broader access via control policy still
  if (agent.type === 'orchestrator') {
    return ['*'];
  }
  return tools;
}

/**
 * Check if agent may invoke a tool.
 */
export function agentMayUseTool(agentId, toolName) {
  const allowed = getAllowedToolsForAgent(agentId);
  if (allowed.includes('*')) return { allow: true, reason: 'orchestrator' };
  if (allowed.includes(toolName)) return { allow: true, reason: 'explicit_tool' };
  // normalize browser_open vs browser.open
  const normalized = String(toolName).replace(/_/g, '.');
  if (allowed.includes(normalized) || allowed.map((t) => t.replace(/_/g, '.')).includes(normalized)) {
    return { allow: true, reason: 'normalized_match' };
  }
  const agent = getAgent(agentId);
  const cap = TOOL_CAPABILITY_MAP[toolName] || TOOL_CAPABILITY_MAP[normalized];
  if (cap && agent?.capabilities?.includes(cap)) {
    return { allow: true, reason: `capability:${cap}` };
  }
  return {
    allow: false,
    reason: `Agent ${agentId} is not permitted to use tool ${toolName} (least privilege)`,
  };
}

export function assertAgentTool(agentId, toolName) {
  const check = agentMayUseTool(agentId, toolName);
  if (!check.allow) {
    const err = new Error(check.reason);
    err.status = 403;
    err.code = 'AGENT_TOOL_DENIED';
    throw err;
  }
  return check;
}
