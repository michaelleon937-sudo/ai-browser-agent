# A2A agent endpoint

The agent exposes a tenant-scoped A2A JSON-RPC endpoint through the existing Control API.

- Agent card: `GET /api/control/v1/a2a/agent-card`
- JSON-RPC endpoint: `POST /api/control/v1/a2a`
- Protocol version: A2A `0.3.0`
- Implemented methods: `message/send`, `tasks/get`
- Streaming, push notifications and cancellation are not advertised or implemented.

Authentication uses the existing Control API bearer token. In multi-tenant mode, requests must also include a valid HMAC-signed `X-Nexora-Tenant-Token`; tenant identity is never accepted from JSON-RPC params. The endpoint delegates task creation, execution and lookup to the existing Control invocation layer, preserving tool policy, audit records, tenant partitioning and idempotency. A request's JSON-RPC id is used as the idempotency seed unless an `Idempotency-Key` header is supplied.

A new `message/send` request creates a task and starts a run. A follow-up message can set `message.contextId` to reuse a task in the same tenant. `tasks/get` expects the run id in `params.id`. Task result artifacts are bounded to 30,000 characters.

Set `A2A_PUBLIC_URL` to the externally reachable service origin when the service runs behind a reverse proxy. No deployment or environment changes are performed by this code change.
