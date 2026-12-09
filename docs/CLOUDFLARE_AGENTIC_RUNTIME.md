# Cloudflare Agentic Preview Runtime

This runtime extends the isolated `ai-browser-agent-preview` Worker. It keeps the existing bundled Browser Rendering client, Workers AI binding, tenant-token verifier, ReplayGuard namespace and email runtime. The production Worker is not a deployment target.

## HTTP API

- `GET /healthz` — runtime and binding health.
- `GET /.well-known/agent-card.json` — public A2A Agent Card.
- `POST /api/agent/v1/run` — `{ goal, taskId?, allowedDomains?, maxSteps? }`.
- `POST /api/agent/v1/continue` — `{ taskId, maxSteps? }`.
- `POST /api/agent/v1/status` — `{ taskId }`.
- `POST /api/agent/v1/approve` — `{ taskId, approvalId, approved }`.
- `POST /api/agent/v1/cancel` — `{ taskId }`.
- `POST /mcp` — MCP JSON-RPC `initialize`, `tools/list`, `tools/call`, `ping`.
- `POST /a2a` — A2A JSON-RPC `message/send`, `tasks/get`, `tasks/cancel`.

Every protected route requires `Authorization: Bearer <CONTROL_TOKEN>` and a fresh signed `x-nexora-tenant-token`, using the same issuer, audience, HMAC and replay protection as the existing control API. The optional `x-operator-id` must match the token subject. Task IDs and browser sessions are isolated by tenant and task.

## Runtime guarantees

- Workers AI performs a bounded tool-calling loop (default 6 steps, hard maximum 10). gpt-oss tool arguments are normalized whether returned as JSON strings or objects.
- Task state, messages, evidence events, approvals and tenant memory are stored in the existing ReplayGuard Durable Object namespace. State is size-limited and expires after 7 days; memory expires after 30 days.
- Browser Run sessions are reused by task with a 20-minute keep-alive. Allowed public domains are fixed per task; local/private hosts and non-HTTP(S) URLs are rejected.
- Read-only browser inspection is the default. Submit/send/pay/purchase/delete/cancel/transfer/publish/deploy controls and Enter inside forms pause for explicit approval. Password, payment and credential fields are blocked.
- Task completion requires at least one successful evidence event ID. The agent can delegate at most three read-only specialists; specialists cannot recursively delegate.
- No arbitrary JavaScript evaluation, terminal execution, external messaging, payments, purchases, production deployment or external account mutation is exposed by this Worker runtime.

## Required Preview bindings

`AI`, `BROWSER`, and `REPLAY_GUARD` are required. Existing `CONTROL_TOKEN` and `NEXORA_AGENT_SHARED_SECRET` secrets remain inherited; their values are never read or emitted. The existing email runtime remains in place; inbound email routing stays disabled and outbound remains test-only.

## Verification

`tests/unit/cloudflare-agent-runtime.test.js` covers Workers AI tool-call normalization, domain matching, evidence-gated completion, durable task state, and approval-before-submit behavior. The worker and runtime modules also pass Node syntax checks.
