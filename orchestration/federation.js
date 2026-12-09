import { createHash, randomUUID } from 'node:crypto';
import { createSpecialistFactory } from './specialist-factory.js';

const MAX_GOAL = 8_000;
const MAX_CARD_BYTES = 64 * 1024;
const MAX_RESPONSE_BYTES = 256 * 1024;
const ID_PATTERN = /^[a-z][a-z0-9_-]{1,63}$/;
const TERMINAL = new Set(['TASK_STATE_COMPLETED', 'TASK_STATE_FAILED', 'TASK_STATE_CANCELED', 'TASK_STATE_REJECTED', 'TASK_STATE_INPUT_REQUIRED']);

function error(message, code = 'A2A_FEDERATION_ERROR', status = 502) {
  return Object.assign(new Error(message), { code, status });
}

function httpsUrl(value, base, label) {
  let url;
  try { url = new URL(value, base); } catch { throw error(label + ' must be a valid URL', 'A2A_PEER_CONFIG_INVALID', 400); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw error(label + ' must be HTTPS without credentials, query, or fragment', 'A2A_PEER_CONFIG_INVALID', 400);
  }
  return url;
}

function normalizePeer(input) {
  const id = String(input?.id || '').trim().toLowerCase();
  if (!ID_PATTERN.test(id)) throw error('Remote peer id is invalid', 'A2A_PEER_CONFIG_INVALID', 400);
  const base = httpsUrl(input.url, undefined, 'Remote peer URL');
  const card = httpsUrl(input.agentCardUrl || '/.well-known/agent-card.json', base, 'Agent Card URL');
  if (card.origin !== base.origin) throw error('Agent Card URL must remain on the configured peer origin', 'A2A_PEER_CONFIG_INVALID', 400);
  const capabilities = [...new Set((input.capabilities || []).map((x) => String(x).trim().toLowerCase()).filter((x) => /^[a-z][a-z0-9_-]{0,63}$/.test(x)))];
  if (!capabilities.length) throw error('An explicit capability allowlist is required', 'A2A_PEER_CONFIG_INVALID', 400);
  if (typeof input.authToken !== 'string' && typeof input.authTokenProvider !== 'function') throw error('A peer bearer credential is required', 'A2A_PEER_CONFIG_INVALID', 400);
  return Object.freeze({ id, baseUrl: base.toString(), origin: base.origin, cardUrl: card.toString(), capabilities, authToken: input.authToken || null, authTokenProvider: input.authTokenProvider || null });
}

async function readJson(response, maxBytes) {
  const declared = Number(response.headers?.get?.('content-length') || 0);
  if (declared > maxBytes) throw error('Remote response exceeds size limit', 'A2A_RESPONSE_TOO_LARGE');
  const text = await response.text();
  if (Buffer.byteLength(text, 'utf8') > maxBytes) throw error('Remote response exceeds size limit', 'A2A_RESPONSE_TOO_LARGE');
  try { return JSON.parse(text); } catch { throw error('Remote agent returned invalid JSON', 'A2A_INVALID_RESPONSE'); }
}

function abortGuard(signal, timeoutMs) {
  const controller = new AbortController();
  const abort = () => controller.abort(signal?.reason || new Error('Aborted'));
  if (signal?.aborted) abort(); else signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(() => controller.abort(new Error('Timed out')), timeoutMs);
  return { signal: controller.signal, cleanup: () => { clearTimeout(timer); signal?.removeEventListener('abort', abort); } };
}

function wait(ms, signal) {
  if (signal?.aborted) return Promise.reject(signal.reason || new Error('Aborted'));
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(done, ms);
    function done() { signal?.removeEventListener('abort', aborted); resolve(); }
    function aborted() { clearTimeout(timer); signal?.removeEventListener('abort', aborted); reject(signal.reason || new Error('Aborted')); }
    signal?.addEventListener('abort', aborted, { once: true });
  });
}

export function createAgentFederation({ peers = [], fetchImpl = globalThis.fetch, tenantTokenProvider, defaultTimeoutMs = 8_000, now = Date.now, agentCardCacheTtlMs = 300_000 } = {}) {
  if (typeof fetchImpl !== 'function') throw new TypeError('fetch implementation required');
  if (typeof tenantTokenProvider !== 'function') throw new TypeError('tenant token provider required');
  if (!Array.isArray(peers) || peers.length > 32) throw new TypeError('At most 32 peers may be configured');
  const configured = new Map();
  const discovered = new Map();
  const requestedCacheTtl = Number(agentCardCacheTtlMs);
  const cacheTtlMs = Number.isFinite(requestedCacheTtl) ? Math.max(1_000, Math.min(3_600_000, requestedCacheTtl)) : 300_000;
  for (const input of peers) {
    const peer = normalizePeer(input);
    if (configured.has(peer.id)) throw error('Duplicate remote peer: ' + peer.id, 'A2A_PEER_CONFIG_INVALID', 400);
    configured.set(peer.id, peer);
  }

  async function request(peer, url, init = {}, { signal, timeoutMs = defaultTimeoutMs, maxBytes = MAX_RESPONSE_BYTES } = {}) {
    const guard = abortGuard(signal, Math.max(250, Math.min(60_000, Number(timeoutMs) || defaultTimeoutMs)));
    try {
      const response = await fetchImpl(url, { ...init, signal: guard.signal, redirect: 'error', headers: { accept: 'application/json', ...(init.headers || {}) } });
      if (response.url && new URL(response.url).origin !== peer.origin) throw error('Remote request changed origin', 'A2A_PEER_ENDPOINT_REJECTED');
      if (!response.ok) throw error('Remote agent returned HTTP ' + response.status, 'A2A_REMOTE_HTTP_ERROR');
      return await readJson(response, maxBytes);
    } catch (cause) {
      if (guard.signal.aborted || cause?.name === 'AbortError') throw error('Remote request timed out or was cancelled', 'A2A_REMOTE_TIMEOUT', 504);
      throw cause?.code ? cause : error('Remote request failed: ' + String(cause?.message || cause), 'A2A_REMOTE_UNAVAILABLE');
    } finally { guard.cleanup(); }
  }

  async function discoverPeer(peerId, { force = false, signal } = {}) {
    const id = String(peerId || '').trim().toLowerCase();
    const peer = configured.get(id);
    if (!peer) throw error('Peer is not configured: ' + id, 'A2A_PEER_NOT_FOUND', 404);
    const cached = discovered.get(id);
    if (!force && cached && cached.expiresAt > now()) return cached.agent;
    const card = await request(peer, peer.cardUrl, { method: 'GET' }, { signal, maxBytes: MAX_CARD_BYTES });
    if (!card || typeof card.name !== 'string' || !Array.isArray(card.supportedInterfaces)) throw error('Invalid A2A Agent Card', 'A2A_INVALID_AGENT_CARD');
    const binding = card.supportedInterfaces.find((x) => x?.protocolBinding === 'JSONRPC' && String(x.protocolVersion) === '1.0' && typeof x.url === 'string');
    if (!binding) throw error('Peer does not expose A2A JSON-RPC 1.0', 'A2A_PROTOCOL_UNSUPPORTED');
    const endpoint = httpsUrl(binding.url, peer.baseUrl, 'A2A endpoint');
    if (endpoint.origin !== peer.origin) throw error('Agent Card endpoint escaped configured origin', 'A2A_PEER_ENDPOINT_REJECTED');
    const advertised = new Set();
    for (const skill of card.skills || []) {
      if (skill?.id) advertised.add(String(skill.id).toLowerCase());
      for (const tag of skill?.tags || []) advertised.add(String(tag).toLowerCase());
    }
    const capabilities = peer.capabilities.filter((x) => advertised.has(x));
    if (!capabilities.length) throw error('Agent Card has no configured capabilities', 'A2A_CAPABILITY_MISMATCH', 403);
    const discoveredAtMs = now();
    const agent = Object.freeze({ id, name: card.name.slice(0, 120), description: String(card.description || '').slice(0, 500), version: String(card.version || '').slice(0, 40), endpoint: endpoint.toString(), capabilities, discoveredAt: new Date(discoveredAtMs).toISOString() });
    discovered.set(id, { agent, expiresAt: discoveredAtMs + cacheTtlMs });
    return agent;
  }

  async function authHeaders(peer, tenantId) {
    const tenant = String(tenantId || '').trim();
    if (!tenant || tenant.length > 128) throw error('Trusted tenantId is required', 'A2A_TENANT_REQUIRED', 400);
    const token = peer.authToken || await peer.authTokenProvider?.({ peerId: peer.id, tenantId: tenant });
    const tenantToken = await tenantTokenProvider({ peerId: peer.id, tenantId: tenant });
    if (typeof token !== 'string' || !token.trim()) throw error('Peer credential unavailable', 'A2A_PEER_AUTH_UNAVAILABLE', 503);
    if (typeof tenantToken !== 'string' || !tenantToken.trim()) throw error('Signed tenant token unavailable', 'A2A_TENANT_TOKEN_UNAVAILABLE', 503);
    return { authorization: 'Bearer ' + token, 'X-Nexora-Tenant-Token': tenantToken };
  }

  async function rpc(peerId, method, params, { tenantId, idempotencyKey, signal, timeoutMs } = {}) {
    const peer = configured.get(String(peerId || '').trim().toLowerCase());
    if (!peer) throw error('Peer is not configured', 'A2A_PEER_NOT_FOUND', 404);
    // Validate tenant identity and obtain scoped credentials before any network request.
    const headers = await authHeaders(peer, tenantId);
    const agent = await discoverPeer(peer.id, { signal });
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
    const requestId = randomUUID();
    const payload = await request(peer, agent.endpoint, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: requestId, method, params }) }, { signal, timeoutMs });
    if (payload?.jsonrpc !== '2.0' || payload.id !== requestId) throw error('JSON-RPC response does not match request', 'A2A_INVALID_RESPONSE');
    if (payload.error) throw Object.assign(error(String(payload.error.message || 'Remote RPC failed'), 'A2A_REMOTE_RPC_ERROR'), { remoteCode: payload.error.code });
    if (!Object.hasOwn(payload, 'result')) throw error('JSON-RPC response has no result', 'A2A_INVALID_RESPONSE');
    return payload.result;
  }

  async function sendTask(peerId, { tenantId, goal, contextId, idempotencyKey, name, signal } = {}) {
    const text = String(goal || '').trim();
    const key = String(idempotencyKey || '').trim();
    if (!text || text.length > MAX_GOAL) throw error('Goal must contain 1 to 8,000 characters', 'A2A_INVALID_GOAL', 400);
    if (key.length < 8 || key.length > 256) throw error('Stable idempotency key (8-256 chars) required', 'A2A_IDEMPOTENCY_REQUIRED', 400);
    const message = { messageId: randomUUID(), role: 'ROLE_USER', parts: [{ text }] };
    if (contextId) message.contextId = String(contextId).slice(0, 128);
    return rpc(peerId, 'SendMessage', { name: String(name || 'Federated task').slice(0, 120), message }, { tenantId, idempotencyKey: key, signal });
  }

  async function getTask(peerId, { tenantId, taskId, signal } = {}) {
    const id = String(taskId || '').trim();
    if (!id || id.length > 128) throw error('Valid remote task id required', 'A2A_INVALID_TASK_ID', 400);
    return rpc(peerId, 'GetTask', { id }, { tenantId, signal });
  }

  async function cancelTask(peerId, { tenantId, taskId, idempotencyKey, signal } = {}) {
    const id = String(taskId || '').trim();
    const key = String(idempotencyKey || '').trim();
    if (!id || id.length > 128) throw error('Valid remote task id required', 'A2A_INVALID_TASK_ID', 400);
    if (key.length < 8 || key.length > 256) throw error('Stable cancellation idempotency key required', 'A2A_IDEMPOTENCY_REQUIRED', 400);
    return rpc(peerId, 'CancelTask', { id }, { tenantId, idempotencyKey: key, signal });
  }

  async function runTask(peerId, input = {}, options = {}) {
    const submitted = await sendTask(peerId, { ...input, signal: options.signal });
    let task = submitted?.task || submitted;
    const taskId = String(task?.id || '');
    if (!taskId) throw error('Remote peer returned no task id', 'A2A_INVALID_RESPONSE');
    const maxWaitMs = Math.max(1_000, Math.min(600_000, Number(options.maxWaitMs) || 120_000));
    const requestedPollMs = options.pollIntervalMs == null ? 1_500 : Number(options.pollIntervalMs);
    const pollMs = Number.isFinite(requestedPollMs) ? Math.max(0, Math.min(15_000, requestedPollMs)) : 1_500;
    const deadline = now() + maxWaitMs;
    const cancellationKey = (suffix) => 'a2a_cancel_' + createHash('sha256').update(String(input.idempotencyKey) + ':' + suffix).digest('hex').slice(0, 48);
    const bestEffortCancel = (suffix) => cancelTask(peerId, { tenantId: input.tenantId, taskId, idempotencyKey: cancellationKey(suffix) }).catch(() => null);
    while (!TERMINAL.has(String(task?.status?.state || '').toUpperCase())) {
      if (options.signal?.aborted) {
        await bestEffortCancel('aborted');
        throw options.signal.reason || error('Federated task cancelled', 'A2A_REMOTE_CANCELLED', 499);
      }
      if (now() >= deadline) {
        await bestEffortCancel('timeout');
        throw error('Remote task exceeded its execution deadline; cancellation was requested', 'A2A_REMOTE_TASK_TIMEOUT', 504);
      }
      try {
        await wait(Math.min(pollMs, Math.max(0, deadline - now())), options.signal);
      } catch (cause) {
        await bestEffortCancel('aborted');
        throw options.signal?.reason || cause;
      }
      try {
        task = await getTask(peerId, { tenantId: input.tenantId, taskId, signal: options.signal });
      } catch (cause) {
        await bestEffortCancel(options.signal?.aborted ? 'aborted' : 'poll-error');
        if (options.signal?.aborted) throw options.signal.reason || error('Federated task cancelled', 'A2A_REMOTE_CANCELLED', 499);
        throw cause;
      }
    }
    const state = String(task?.status?.state || '').toUpperCase();
    return { ok: state === 'TASK_STATE_COMPLETED', requiresHumanInput: state === 'TASK_STATE_INPUT_REQUIRED', peerId: String(peerId), task, state, artifacts: Array.isArray(task?.artifacts) ? task.artifacts : [] };
  }

  function listPeers() {
    return [...configured.values()].map((peer) => {
      const cached = discovered.get(peer.id);
      const agent = cached && cached.expiresAt > now() ? cached.agent : null;
      return { id: peer.id, configuredCapabilities: [...peer.capabilities], discovered: Boolean(agent), agent: agent ? { ...agent, capabilities: [...agent.capabilities] } : null };
    });
  }

  return Object.freeze({ discoverPeer, discoverAll: (options = {}) => Promise.all([...configured.keys()].map((id) => discoverPeer(id, options))), listPeers, sendTask, getTask, cancelTask, runTask });
}


// Compose remote A2A peers into the same trusted specialist registry used by
// runObjective. Delegation is approval-gated by default and never imports code.
export async function createFederatedSpecialistFactory({
  registry,
  federation,
  tenantId,
  peerIds,
  requireApproval = true,
} = {}) {
  if (!registry || typeof registry.fork !== 'function') {
    throw new TypeError('A forkable trusted agent registry is required for tenant isolation');
  }
  const scopedRegistry = registry.fork();
  if (!federation || typeof federation.discoverAll !== 'function' || typeof federation.runTask !== 'function') {
    throw new TypeError('A configured A2A federation client is required');
  }
  const trustedTenantId = String(tenantId || '').trim();
  if (!trustedTenantId || trustedTenantId.length > 128) {
    throw error('Trusted tenantId is required to compose remote specialists', 'A2A_TENANT_REQUIRED', 400);
  }

  const agents = peerIds?.length
    ? await Promise.all(peerIds.map((id) => federation.discoverPeer(id)))
    : await federation.discoverAll();
  if (!agents.length) throw error('No configured remote agents were discovered', 'A2A_NO_REMOTE_AGENTS', 503);

  const toolCatalog = [...scopedRegistry.getToolCatalog()];
  const specialistDefinitions = [];
  const specialistIds = new Set();
  const instanceId = randomUUID().replace(/-/g, '').slice(0, 12);
  for (const agent of agents) {
    for (const capability of agent.capabilities || []) {
      const tool = 'a2a.remote.' + instanceId + '.' + agent.id.slice(0, 32) + '.' + capability.slice(0, 32);
      const id = ('remote_' + instanceId + '_' + agent.id.slice(0, 24) + '_' + capability.slice(0, 16)).slice(0, 64);
      if (specialistIds.has(id) || toolCatalog.some((entry) => entry.tool === tool)) {
        throw error('Remote specialist identifier collides with an existing tool or specialist', 'A2A_SPECIALIST_COLLISION', 409);
      }
      specialistIds.add(id);
      const handler = async (args = {}, context = {}) => {
        const contextTenant = context.tenantId == null ? '' : String(context.tenantId);
        if (contextTenant !== trustedTenantId) {
          throw error('Remote specialist tenant context mismatch', 'A2A_TENANT_MISMATCH', 403);
        }
        const stepId = typeof context.stepId === 'string' ? context.stepId.trim() : '';
        const planId = typeof context.planId === 'string' && context.planId.trim() ? context.planId.trim() : 'unplanned';
        const suppliedIdempotencyKey = typeof args.idempotencyKey === 'string' ? args.idempotencyKey.trim() : '';
        const idempotencyKey = stepId
          ? 'a2a_' + createHash('sha256').update([trustedTenantId, planId, stepId, agent.id, capability].join('\0')).digest('hex').slice(0, 48)
          : suppliedIdempotencyKey;
        if (!idempotencyKey) throw error('A trusted objective step ID or explicit idempotency key is required', 'A2A_IDEMPOTENCY_REQUIRED', 400);
        const result = await federation.runTask(agent.id, {
          tenantId: trustedTenantId,
          goal: args.goal,
          contextId: args.contextId,
          idempotencyKey,
          name: args.name || (agent.name + ' delegated task'),
        }, { signal: context.signal, maxWaitMs: args.maxWaitMs });
        return {
          ok: result.ok === true,
          capability,
          remoteAgentId: agent.id,
          remoteTaskId: result.task?.id || result.task?.taskId || null,
          remoteState: result.state,
          requiresHumanInput: result.requiresHumanInput === true,
          artifacts: result.artifacts,
          verificationRequired: true,
        };
      };
      toolCatalog.push({ tool, handler, requiresApproval: requireApproval === true, denied: false });
      specialistDefinitions.push({
        id,
        capability,
        tool,
        name: agent.name + ' — ' + capability,
        description: 'Provide a goal for this tenant-scoped remote A2A specialist. The orchestrator derives a stable idempotency key from the objective step; remote artifacts require local QA.',
      });
    }
  }

  const factory = createSpecialistFactory({ registry: scopedRegistry, toolCatalog, maxTools: 1 });
  const specialists = [];
  try {
    for (const definition of specialistDefinitions) {
      specialists.push(factory.spawn({
        id: definition.id,
        capability: definition.capability,
        tools: [definition.tool],
        name: definition.name,
        description: definition.description,
        requiresApprovalFor: requireApproval ? [definition.tool] : [],
        maxConcurrent: 1,
      }));
    }
  } catch (cause) {
    factory.dispose();
    throw cause;
  }

  return Object.freeze({
    registry: scopedRegistry,
    specialistFactory: factory,
    specialists: Object.freeze(specialists),
    dispose: () => factory.dispose(),
  });
}
