// control/index.js
// Versioned Control HTTP API: /api/control/v1

import express from 'express';
import { nanoid } from 'nanoid';
import { controlAuthMiddleware, getControlToken, isProductionEnv } from './auth.js';
import { ALLOWED_TOOLS, FORBIDDEN_TOOLS } from './policy.js';
import { agentTools } from './tools/agent.js';
import { browserTools } from './tools/browser.js';
import { githubTools } from './tools/github.js';
import { renderTools } from './tools/render.js';
import { repairTools } from './repair.js';
import { websiteEngineTools } from './tools/website-engine.js';
import { creativeEngineTools } from './tools/creative-engine.js';
import { supervisorTools } from './tools/supervisor.js';
import { businessGrowthTools } from '../integrations/business-growth.js';
import { composioTools } from './tools/composio.js';
import { invokeControlTool } from './invoke.js';
import { LEGACY_TENANT } from '../database/index.js';
import { tenantContextMiddleware } from './tenant-auth.js';
import { clientRevenueIntelligenceTools } from '../integrations/client-revenue-intelligence.js';
import { fleetTools } from './tools/fleet.js';
import { swarmTools } from './tools/swarm.js';
import { observabilityTools } from './tools/observability.js';
import { domainTools } from './tools/domain.js';
import { safetyMiracleTools } from './tools/safety-miracle.js';
import { outreachTools } from './tools/outreach.js';
import { registerA2ARoutes } from './a2a.js';

const TOOLS = {
  ...agentTools,
  ...browserTools,
  ...githubTools,
  ...renderTools,
  ...repairTools,
  ...websiteEngineTools,
  ...creativeEngineTools,
  ...supervisorTools,
  ...businessGrowthTools,
  ...composioTools,
  ...clientRevenueIntelligenceTools,
  ...fleetTools,
  ...swarmTools,
  ...observabilityTools,
  ...domainTools,
  ...safetyMiracleTools,
  ...outreachTools,
};

export function listRegisteredTools() { return Object.keys(TOOLS); }

export async function executeTool(toolName, args, ctx = {}) {
  const outcome = await invokeControlTool({
    toolName,
    args,
    operatorId: ctx.operatorId || 'control-operator',
    tenantId: ctx.tenantId || LEGACY_TENANT,
    idempotencyKey: ctx.idempotencyKey || null,
    approvalContract: ctx.approvalContract || null,
    capabilities: ctx.capabilities || [],
    requestId: ctx.requestId,
    source: ctx.source || 'internal',
  });
  if (!outcome.ok) {
    const error = new Error(outcome.body?.error || 'Control tool execution failed');
    error.status = outcome.status;
    error.code = outcome.body?.code;
    throw error;
  }
  return outcome.body?.result;
}

export { invokeControlTool };

export function createControlRouter() {
  const router = express.Router();

  router.get('/health', (req, res) => {
    const tokenConfigured = Boolean(getControlToken());
    if (!tokenConfigured && isProductionEnv()) {
      return res.status(503).json({
        ok: false,
        error: 'CONTROL_TOKEN is required in production; Control API is fail-closed',
      });
    }
    return res.json({
      ok: true,
      service: 'control',
      version: 'v1',
      tools: listRegisteredTools(),
      forbiddenNeverRegistered: FORBIDDEN_TOOLS,
      tokenConfigured,
    });
  });

  router.post('/tools/:toolName', controlAuthMiddleware, tenantContextMiddleware, async (req, res) => {
    const toolName = req.params.toolName;
    const requestId = req.headers['x-request-id'] || nanoid(12);
    const identity = req.nexoraTenant || {
      tenantId: LEGACY_TENANT,
      operatorId: req.controlAuth?.operatorId || 'control-operator',
    };
    const tenantId = identity.tenantId || LEGACY_TENANT;
    const baseOperator = identity.operatorId || req.controlAuth?.operatorId || 'control-operator';
    const operatorId = tenantId === LEGACY_TENANT ? baseOperator : `${baseOperator}:${tenantId}`;
    const body = req.body || {};
    const idempotencyKey = req.headers['idempotency-key'] || body.idempotencyKey || null;
    const approvalContract = req.headers['x-nexora-approval-contract'] || body.approvalContract || null;
    const args = { ...body };
    delete args.idempotencyKey;
    delete args.approvalContract;
    delete args.approved;
    const outcome = await invokeControlTool({
      toolName, args, operatorId, tenantId, idempotencyKey, approvalContract, capabilities: identity.capabilities || [], requestId, source: 'http',
    });
    return res.status(outcome.status).json(outcome.body);
  });

  registerA2ARoutes(router, { controlAuthMiddleware, tenantContextMiddleware });
  return router;
}

export { ALLOWED_TOOLS, FORBIDDEN_TOOLS };
