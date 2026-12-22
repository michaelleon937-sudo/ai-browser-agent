// sdk/create-agent.js
// Agent SDK — simple API to register new specialized / continuous agents at runtime.

import { AGENT_TYPES, AGENT_STATUS } from '../agents/registry.js';
import { kv } from '../database/index.js';

const DYNAMIC_PREFIX = 'sdk:dynamic-agents';

/**
 * Create / register a dynamic agent definition.
 * Dynamic agents live alongside CORE + EXTRA definitions.
 */
export function createAgent({
  id,
  name,
  type = AGENT_TYPES.ACTIVE,
  description = '',
  capabilities = [],
  tools = [],
  schedule = null,
  continuous = false,
  priority = 5,
  memory = true,
  metadata = {},
} = {}) {
  if (!id || !name) {
    throw new Error('createAgent requires id and name');
  }

  const def = {
    id: String(id),
    name: String(name),
    type,
    description,
    capabilities: Array.isArray(capabilities) ? capabilities : [],
    tools: Array.isArray(tools) ? tools : [],
    schedule: schedule || null,
    continuous: Boolean(continuous || schedule),
    priority: Number(priority) || 5,
    memory: Boolean(memory),
    metadata,
    source: 'sdk',
    createdAt: new Date().toISOString(),
  };

  const all = kv.get(DYNAMIC_PREFIX) || {};
  all[def.id] = def;
  kv.set(DYNAMIC_PREFIX, all);

  return def;
}

export function listDynamicAgents() {
  const all = kv.get(DYNAMIC_PREFIX) || {};
  return Object.values(all);
}

export function getDynamicAgent(id) {
  const all = kv.get(DYNAMIC_PREFIX) || {};
  return all[id] || null;
}

export function removeDynamicAgent(id) {
  const all = kv.get(DYNAMIC_PREFIX) || {};
  if (!all[id]) return false;
  delete all[id];
  kv.set(DYNAMIC_PREFIX, all);
  return true;
}

/**
 * Example:
 * createAgent({
 *   id: 'mon-my-keywords',
 *   name: 'My Keyword Monitor',
 *   type: 'continuous',
 *   capabilities: ['research'],
 *   schedule: '0 0,12 * * *',
 *   continuous: true,
 * });
 */
export { AGENT_TYPES, AGENT_STATUS };
