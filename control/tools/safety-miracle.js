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
  getOrCreateTwin, updateTwin, computeNextBestAction, listTwins, searchTwins, recordTwinEvent,
} from '../../miracle/client-twin.js';
import { runOpportunityRadar, listRadarOpportunities, ingestNexoraOpportunity } from '../../miracle/opportunity-radar.js';
import { buildAutoProposal, getAutoProposal, listAutoProposals } from '../../miracle/auto-proposal.js';
import { healBrowserFailure, executeBrowserHeal } from '../../miracle/self-healing-browser.js';
import { routeAndEstimateCost, logModelUsage, invokeRoutedModel } from '../../miracle/model-router.js';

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

  async 'miracle.radar.run'(args = {}) {
    return { ok: true, ...runOpportunityRadar(args) };
  },
  async 'miracle.radar.list'(args = {}) {
    return { ok: true, opportunities: listRadarOpportunities({ limit: args.limit }) };
  },

  async 'miracle.auto_proposal'(args = {}) {
    return { ok: true, pack: buildAutoProposal(args) };
  },
  async 'miracle.proposal.get'(args = {}) {
    const id = String(args.id || '').trim();
    if (!id) throw new Error('proposal id is required');
    return { ok: true, pack: getAutoProposal(id) };
  },
  async 'miracle.proposal.list'(args = {}) {
    const limit = Math.max(1, Math.min(Number(args.limit) || 20, 100));
    return { ok: true, packs: listAutoProposals({ limit }) };
  },

  async 'miracle.heal_browser'(args = {}) {
    if (args.execute === true) {
      const hits = new Set(Array.isArray(args.scriptedHits) ? args.scriptedHits : []);
      return {
        ok: true,
        execution: await executeBrowserHeal({
          ...args,
          page: {
            tryLocator: async (locator) => ({ ok: hits.has(locator?.value) || hits.has(locator?.type), state: { url: args.expectedUrl || null, locator } }),
          },
          validate: async (state) => {
            if (args.uncertain) return { ok: false, uncertain: true, reason: 'caller marked validation uncertain' };
            return { ok: Boolean(state?.locator), reason: state?.locator ? 'scripted hit' : 'miss' };
          },
        }),
      };
    }
    return { ok: true, plan: healBrowserFailure(args), executed: false };
  },

  async 'miracle.route_model'(args = {}) {
    if (args.invoke === true) {
      return {
        ok: true,
        invocation: await invokeRoutedModel({
          taskType: args.taskType || 'default',
          prompt: args.prompt,
          availability: args.availability,
          timeoutMs: args.timeoutMs,
          maxCostUsd: args.maxCostUsd,
          invoke: args.simulatedText
            ? async ({ provider }) => ({ ok: true, text: String(args.simulatedText), model: provider })
            : null,
        }),
      };
    }
    if (args.log) return { ok: true, ...logModelUsage(args) };
    return { ok: true, route: routeAndEstimateCost(args.taskType || 'default', args) };
  },
};
