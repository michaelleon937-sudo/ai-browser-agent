// control/tools/safety-miracle.js

import { agentMayUseTool, getAllowedToolsForAgent } from '../../safety/permissions.js';
import { evaluateActionPolicy, requiresHumanApproval } from '../../safety/policy-engine.js';
import { runDryRunJourney, getDryRun, maybeDryRunTool } from '../../safety/dry-run.js';
import {
  killAgent, reviveAgent, killAllContinuous, listKilledAgents,
  isGlobalKillActive, assertAgentRunnable, getCircuitState,
} from '../../safety/kill-switch.js';
import { auditLog, listAuditLog, formatAuditForHuman } from '../../safety/audit-log.js';
import { createAgent, listDynamicAgents, getDynamicAgent, removeDynamicAgent } from '../../sdk/create-agent.js';
import { listToolSchemas, validateToolArgs, openApiFragment } from '../../sdk/tool-registry.js';
import {
  getOrCreateTwin, updateTwin, computeNextBestAction, listTwins, searchTwins, recordTwinEvent, syncTwinsFromNexora,
} from '../../miracle/client-twin.js';
import { runOpportunityRadar, listRadarOpportunities, ingestNexoraOpportunity, ingestNexoraOpportunities } from '../../miracle/opportunity-radar.js';
import { buildAutoProposal, getAutoProposal, listAutoProposals } from '../../miracle/auto-proposal.js';
import { healBrowserFailure } from '../../miracle/self-healing-browser.js';
import { routeModel, routeAndEstimateCost, logModelUsage } from '../../miracle/model-router.js';

export const safetyMiracleTools = {
  async 'safety.permissions'(args = {}) {
    if (args.agentId && args.toolName) {
      return { ok: true, ...agentMayUseTool(args.agentId, args.toolName) };
    }
    if (args.agentId) {
      return { ok: true, agentId: args.agentId, allowedTools: getAllowedToolsForAgent(args.agentId) };
    }
    return { ok: false, error: 'agentId required' };
  },

  async 'safety.policy_check'(args = {}) {
    return { ok: true, decision: evaluateActionPolicy(args) };
  },

  async 'safety.dry_run'(args = {}) {
    if (args.dryRunId) return { ok: true, report: getDryRun(args.dryRunId) };
    return { ok: true, report: await runDryRunJourney(args) };
  },

  async 'safety.kill'(args = {}) {
    if (args.allContinuous) return { ok: true, ...killAllContinuous({ reason: args.reason || 'control' }) };
    return { ok: true, ...killAgent(args.agentId, { reason: args.reason || 'control' }) };
  },

  async 'safety.revive'(args = {}) {
    return { ok: true, ...reviveAgent(args.agentId) };
  },

  async 'safety.killed'(args = {}) {
    return { ok: true, globalKill: isGlobalKillActive(), killed: listKilledAgents() };
  },

  async 'safety.circuit'(args = {}) {
    return { ok: true, state: getCircuitState(args.agentId) };
  },

  async 'safety.audit'(args = {}) {
    if (args.write) {
      const entry = auditLog(args);
      return { ok: true, entry, human: formatAuditForHuman(entry) };
    }
    const entries = listAuditLog(args);
    return { ok: true, entries, human: entries.map(formatAuditForHuman) };
  },

  async 'sdk.create_agent'(args = {}) {
    return { ok: true, agent: createAgent(args) };
  },
  async 'sdk.list_agents'(args = {}) {
    return { ok: true, agents: listDynamicAgents() };
  },
  async 'sdk.remove_agent'(args = {}) {
    return { ok: true, removed: removeDynamicAgent(args.id || args.agentId) };
  },
  async 'sdk.tool_schemas'(args = {}) {
    if (args.toolName) return { ok: true, validation: validateToolArgs(args.toolName, args.args || {}) };
    return { ok: true, tools: listToolSchemas(), openapi: args.openapi ? openApiFragment() : undefined };
  },

  async 'miracle.twin.get'(args = {}) {
    return { ok: true, twin: getOrCreateTwin(args) };
  },
  async 'miracle.twin.sync_batch'(args = {}) {
    const result = syncTwinsFromNexora(args.clients || []);
    return { ok: true, synced: result.synced, failed: result.failed, clientIds: result.clientIds, errors: result.errors };
  },

  async 'miracle.twin.update'(args = {}) {
    const { clientId, id, ...patch } = args;
    if (!clientId && !id) throw new Error('clientId is required.');
    return { ok: true, twin: updateTwin(clientId || id, patch) };
  },
  async 'miracle.twin.nba'(args = {}) {
    return { ok: true, action: computeNextBestAction(args.clientId || args.id) };
  },
  async 'miracle.twin.list'(args = {}) {
    return { ok: true, twins: listTwins({ limit: args.limit }) };
  },
  async 'miracle.twin.search'(args = {}) {
    return { ok: true, twins: searchTwins(args.query || '', { limit: args.limit }) };
  },

  async 'miracle.radar.ingest'(args = {}) {
    return { ok: true, ...ingestNexoraOpportunity(args) };
  },

  async 'miracle.radar.ingest_batch'(args = {}) {
    return { ok: true, ...ingestNexoraOpportunities(args.opportunities || []) };
  },

  async 'miracle.radar.run'(args = {}) {
    return { ok: true, ...runOpportunityRadar(args) };
  },
  async 'miracle.radar.list'(args = {}) {
    return { ok: true, opportunities: listRadarOpportunities({ limit: args.limit }) };
  },

  async 'miracle.auto_proposal'(args = {}) {
    if (args.id) return { ok: true, pack: getAutoProposal(args.id) };
    if (args.list) return { ok: true, packs: listAutoProposals({ limit: args.limit }) };
    return { ok: true, pack: buildAutoProposal(args) };
  },

  async 'miracle.heal_browser'(args = {}) {
    return { ok: true, plan: healBrowserFailure(args) };
  },

  async 'miracle.route_model'(args = {}) {
    if (args.log) return { ok: true, ...logModelUsage(args) };
    return { ok: true, route: routeAndEstimateCost(args.taskType || 'default', args) };
  },
};
