// agents/execution-contract.js
// Execution contracts for every registered fleet agent.
// Dry-run proves the contract can be invoked without external side effects.
// A completed dry-run is not evidence that a provider, browser, or customer action ran.

import { AGENT_DEFINITIONS, getAgent } from './registry.js';

export function buildExecutionContract(definition) {
  const tools = Array.isArray(definition.tools) ? definition.tools.filter(Boolean) : [];
  return {
    id: definition.id,
    name: definition.name,
    type: definition.type,
    responsibility: definition.description || '',
    supportedTasks: Array.isArray(definition.capabilities) ? definition.capabilities : [],
    inputSchema: {
      type: 'object',
      additionalProperties: true,
      properties: {
        goal: { type: 'string' },
        tenantId: { type: 'string' },
      },
    },
    outputSchema: {
      type: 'object',
      required: ['status', 'agentId', 'mode'],
      properties: {
        status: { type: 'string' },
        agentId: { type: 'string' },
        mode: { enum: ['dry_run'] },
      },
    },
    tools,
    permissionScope: tools.length ? 'tool_allowlist' : 'no_tools_declared',
    requiredCredentials: [],
    retry: { maxAttempts: definition.continuous ? 2 : 1, backoffMs: 0 },
    timeoutMs: definition.continuous ? 20000 : 15000,
    cost: { maxUsd: 0, currency: 'USD', spendsMoney: false },
    successCriteria: [
      'dry_run returns dry_run_completed',
      'no external provider, browser, payment, or customer communication is performed',
    ],
    audit: { required: true, channel: 'in_process' },
    dependencies: [],
    continuous: Boolean(definition.continuous),
    schedule: definition.schedule || null,
  };
}

export function listExecutionContracts() {
  return AGENT_DEFINITIONS.map(buildExecutionContract);
}

export function validateFleetContracts() {
  const contracts = listExecutionContracts();
  const ids = contracts.map((contract) => contract.id);
  const duplicates = [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))];
  const incomplete = contracts
    .filter((contract) => !contract.id || !contract.responsibility || !contract.supportedTasks.length || !contract.timeoutMs || !contract.retry || !contract.outputSchema)
    .map((contract) => contract.id);
  return {
    total: contracts.length,
    duplicates,
    incomplete,
    ok: contracts.length >= 90 && duplicates.length === 0 && incomplete.length === 0,
  };
}

export async function executeAgentDryRun({ agentId, input = {}, killed = false } = {}) {
  const agent = getAgent(agentId);
  if (!agent) return { ok: false, status: 'unknown_agent', agentId, mode: 'dry_run', externalSideEffects: false };
  const contract = buildExecutionContract(agent);
  if (killed) {
    return { ok: false, status: 'killed', agentId, mode: 'dry_run', contract, externalSideEffects: false };
  }
  if (input == null || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, status: 'invalid_input', agentId, mode: 'dry_run', contract, externalSideEffects: false };
  }
  return {
    ok: true,
    status: 'dry_run_completed',
    mode: 'dry_run',
    agentId,
    contract,
    wouldUseTools: contract.tools,
    externalSideEffects: false,
    evidence: { inputKeys: Object.keys(input), at: new Date().toISOString() },
  };
}
