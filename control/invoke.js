// control/invoke.js
// Shared Control tool invocation used by HTTP router and MCP gateway.
// Enforces policy, audit, and idempotency â never bypass.

import { nanoid } from 'nanoid';
import { evaluatePolicy, isMutatingTool, isForbiddenTool, requiresApproval } from './policy.js';
import { recordAudit } from './audit.js';
import {
  hashRequest,
  legacyHashRequest,
  lookupIdempotency,
  beginIdempotency,
  completeIdempotency,
  parseStoredResult,
} from './idempotency.js';
import { verifyAndConsumeApprovalContract } from './approval-contract.js';
import { authorizeCapability } from './capabilities.js';
import { LEGACY_TENANT } from '../database/index.js';
import { withTenant } from '../browser/tenant-context.js';
import { agentTools } from './tools/agent.js';
import { browserTools } from './tools/browser.js';
import { githubTools } from './tools/github.js';
import { renderTools } from './tools/render.js';
import { repairTools } from './repair.js';
import { outreachTools } from './tools/outreach.js';
import { crmTools } from './tools/crm.js';
import { composioTools } from './tools/composio.js';
import { billingTools } from './tools/billing.js';
import { biTools } from './tools/bi.js';
import { commercialTools } from './tools/commercial.js';
import { clientDeliveryTools } from './tools/client-delivery.js';
import { websiteEngineTools } from './tools/website-engine.js';
import { creativeEngineTools } from './tools/creative-engine.js';
import { supervisorTools } from './tools/supervisor.js';
import { fleetTools } from './tools/fleet.js';
import { swarmTools } from './tools/swarm.js';
import { observabilityTools } from './tools/observability.js';
import { domainTools } from './tools/domain.js';
import { safetyMiracleTools } from './tools/safety-miracle.js';
import { businessGrowthTools } from '../integrations/business-growth.js';
import { deepBusinessAutopilotTools } from '../integrations/deep-business-autopilot.js';
import { clientRevenueIntelligenceTools } from '../integrations/client-revenue-intelligence.js';

const TOOLS = {
  ...agentTools,
  ...browserTools,
  ...githubTools,
  ...renderTools,
  ...repairTools,
  ...outreachTools,
  ...crmTools,
  ...composioTools,
  ...billingTools,
  ...biTools,
  ...commercialTools,
  ...clientDeliveryTools,
  ...websiteEngineTools,
  ...creativeEngineTools,
  ...supervisorTools,
  ...businessGrowthTools,
  ...deepBusinessAutopilotTools,
  ...clientRevenueIntelligenceTools,
  ...fleetTools,
  ...swarmTools,
  ...observabilityTools,
  ...domainTools,
  ...safetyMiracleTools,
};

export function listInvocableTools() { return Object.keys(TOOLS); }

async function runTool(toolName, args, ctx, approvalVerified = false) {
  if (isForbiddenTool(toolName) || !TOOLS[toolName]) {
    const err = new Error(`Tool "${toolName}" is not registered`);
    err.status = 403;
    throw err;
  }
  const policy = evaluatePolicy({ toolName, args, approvalVerified });
  if (!policy.allow) {
    const err = new Error(policy.reason);
    err.status = policy.status || 403;
    throw err;
  }
  // Bind the tenant for the duration of the tool call. Browser tools reach
  // the session registry through AsyncLocalStorage rather than taking a tenant
  // argument, so without this binding every tool would use the shared legacy
  // context and tenant isolation would silently not apply. The legacy tenant is
  // left unbound so single-tenant installs keep their existing behaviour.
  if (!ctx.tenantId || ctx.tenantId === LEGACY_TENANT) {
    return TOOLS[toolName](args, ctx);
  }
  return withTenant(ctx.tenantId, () => TOOLS[toolName](args, ctx));
}

export async function invokeControlTool(opts = {}) {
  const toolName = String(opts.toolName || '');
  const args = opts.args && typeof opts.args === 'object' ? opts.args : {};
  const operatorId = opts.operatorId || 'control-operator';
  const requestId = opts.requestId || nanoid(12);
  const idempotencyKey = opts.idempotencyKey || null;
  const source = opts.source || 'control';
  // Idempotency keys are unique per tenant, so the tenant must be known before
  // any lookup or insert. A call with no tenant is attributed to LEGACY_TENANT
  // rather than silently sharing the default operator's key space.
  const tenantId = opts.tenantId || LEGACY_TENANT;
  const auditBase = {
    operatorId,
    toolName,
    requestId,
    idempotencyKey,
    action: `tool:${toolName}`,
    details: { source, tenantId },
  };

  if (!toolName) {
    recordAudit({ ...auditBase, status: 'rejected', details: { ...auditBase.details, reason: 'tool name required' } });
    return { ok: false, status: 400, body: { ok: false, error: 'tool name required', requestId } };
  }

  if (isForbiddenTool(toolName)) {
    recordAudit({ ...auditBase, status: 'rejected', details: { ...auditBase.details, reason: 'forbidden' } });
    return {
      ok: false,
      status: 403,
      body: { ok: false, error: `Tool "${toolName}" is forbidden and is not registered`, requestId },
    };
  }

  let idempotencyStarted = false;
  let approvalVerified = false;
  let approvalId = null;
  const consumeApproval = () => {
    const consume = () => verifyAndConsumeApprovalContract(opts.approvalContract, { tenantId, operatorId, toolName, args });
    const result = tenantId === LEGACY_TENANT ? consume() : withTenant(tenantId, consume);
    approvalVerified = true;
    approvalId = result.approvalId;
  };
  const capabilities = tenantId === LEGACY_TENANT ? ['*'] : (Array.isArray(opts.capabilities) ? opts.capabilities : []);
  const authorization = authorizeCapability(toolName, capabilities);
  if (!authorization.allow) {
    recordAudit({ ...auditBase, status: 'rejected', details: { ...auditBase.details, reason: authorization.reason, requiredCapability: authorization.requiredCapability } });
    return { ok: false, status: 403, body: { ok: false, error: authorization.reason, code: 'missing_capability', requiredCapability: authorization.requiredCapability, requiredCapabilities: authorization.requiredCapabilities, missingCapabilities: authorization.missingCapabilities, requestId } };
  }

  try {
    const preflight = evaluatePolicy({ toolName, args, approvalVerified: requiresApproval(toolName) });
    if (!preflight.allow) {
      recordAudit({ ...auditBase, status: 'rejected', details: { ...auditBase.details, reason: preflight.reason } });
      return { ok: false, status: preflight.status || 403, body: { ok: false, error: preflight.reason, requestId } };
    }

    if (isMutatingTool(toolName)) {
      if (!idempotencyKey) {
        recordAudit({
          ...auditBase,
          status: 'rejected',
          details: { ...auditBase.details, reason: 'idempotency key required' },
        });
        return {
          ok: false,
          status: 400,
          body: { ok: false, error: 'Idempotency-Key header is required for mutating tools', requestId },
        };
      }
      const existing = lookupIdempotency(idempotencyKey, tenantId);
      if (existing) {
        const parsed = parseStoredResult(existing);
        const requestHash = hashRequest(toolName, args);
        const legacyHash = legacyHashRequest(toolName, args);
        if (existing.tool_name !== toolName
          || (existing.request_hash !== requestHash && existing.request_hash !== legacyHash)) {
          recordAudit({
            ...auditBase,
            status: 'rejected',
            details: { ...auditBase.details, idempotencyId: existing.id, reason: 'idempotency key conflicts with a different tool or payload' },
          });
          return {
            ok: false,
            status: 409,
            body: { ok: false, error: 'Idempotency key already belongs to a different tool or request payload', code: 'IDEMPOTENCY_KEY_CONFLICT', requestId },
          };
        }
        if (existing.status === 'started') {
          recordAudit({ ...auditBase, status: 'replay_in_progress', details: { ...auditBase.details, idempotencyId: existing.id } });
          return {
            ok: false,
            status: 409,
            body: { ok: false, replayed: true, error: 'The original request is still in progress; inspect its outcome before retrying', code: 'IDEMPOTENCY_IN_PROGRESS', requestId },
          };
        }
        if (existing.status === 'failed' || parsed.result?.ok === false) {
          const previousError = parsed.result?.error || parsed.result?.message || 'previous attempt failed';
          recordAudit({ ...auditBase, status: 'replay_failed', details: { ...auditBase.details, idempotencyId: existing.id } });
          return {
            ok: false,
            status: 409,
            body: { ok: false, replayed: true, error: `Previous attempt failed: ${previousError}. Review external state before using a new idempotency key.`, code: 'IDEMPOTENCY_PREVIOUSLY_FAILED', requestId },
          };
        }
        if (existing.status !== 'completed') {
          recordAudit({ ...auditBase, status: 'rejected', details: { ...auditBase.details, idempotencyId: existing.id, reason: 'unknown idempotency state' } });
          return {
            ok: false,
            status: 409,
            body: { ok: false, replayed: true, error: `Unsupported idempotency state: ${existing.status}`, code: 'IDEMPOTENCY_STATE_UNKNOWN', requestId },
          };
        }
        recordAudit({
          ...auditBase,
          status: 'replayed',
          details: { ...auditBase.details, idempotencyId: existing.id },
        });
        return {
          ok: true,
          status: 200,
          body: { ok: true, replayed: true, tool: toolName, requestId, result: parsed.result },
        };
      }
      if (requiresApproval(toolName)) consumeApproval();
      const started = beginIdempotency({
        idempotencyKey,
        operatorId,
        toolName,
        requestHash: hashRequest(toolName, args),
        tenantId,
      });
      if (!started) throw new Error('Failed to create the idempotency record');
      idempotencyStarted = true;
    }

    if (requiresApproval(toolName) && !approvalVerified) consumeApproval();
    const result = await runTool(toolName, args, { operatorId, requestId, source, tenantId, approvalVerified, idempotencyKey }, approvalVerified);
    if (result && typeof result === 'object' && result.ok === false) {
      const err = new Error(result.error || result.message || `Tool ${toolName} reported ok=false`);
      err.status = Number.isInteger(result.status) && result.status >= 400 ? result.status : 502;
      err.code = result.code || 'TOOL_EXECUTION_FAILED';
      throw err;
    }
    if (isMutatingTool(toolName) && idempotencyKey) {
      completeIdempotency(idempotencyKey, { status: 'completed', result }, tenantId);
    }
    recordAudit({
      ...auditBase,
      status: 'ok',
      target: args.taskId || args.runId || args.path || args.url || args.branch || null,
      details: { ...auditBase.details, ok: true, approvalId },
    });
    return {
      ok: true,
      status: 200,
      body: { ok: true, tool: toolName, requestId, result },
    };
  } catch (err) {
    if (isMutatingTool(toolName) && idempotencyKey && idempotencyStarted) {
      try {
        const existing = lookupIdempotency(idempotencyKey, tenantId);
        const currentHash = hashRequest(toolName, args);
        const legacyHash = legacyHashRequest(toolName, args);
        if (existing?.status === 'started'
          && existing.tool_name === toolName
          && (existing.request_hash === currentHash || existing.request_hash === legacyHash)) {
          completeIdempotency(idempotencyKey, { status: 'failed', result: { error: err.message } }, tenantId);
        }
      } catch {
        // Preserve the original failure. An unresolved idempotency row remains
        // fail-closed as "started" and cannot be replayed as a success.
      }
    }
    const status = err.status || 500;
    recordAudit({
      ...auditBase,
      status: 'error',
      details: { ...auditBase.details, error: err.message, code: err.code || null },
    });
    return {
      ok: false,
      status,
      body: { ok: false, error: err.message, code: err.code || undefined, requestId },
    };
  }
}
