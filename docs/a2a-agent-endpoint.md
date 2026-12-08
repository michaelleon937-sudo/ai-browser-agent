# A2A agent endpoint

The agent exposes an A2A 1.0 JSON-RPC endpoint through the existing Control API.

- Agent Card: `GET /api/control/v1/a2a/agent-card` (directly configurable Agent Card URL)
- JSON-RPC endpoint: `POST /api/control/v1/a2a`
- Protocol binding: JSON-RPC 2.0, A2A protocol version 1.0
- Implemented methods: `SendMessage`, `GetTask`, `ListTasks`
- Streaming, push notifications, extended cards and `CancelTask` are not advertised or implemented.

Authentication uses the existing Control API bearer token. In multi-tenant mode, requests must also include a valid HMAC-signed `X-Nexora-Tenant-Token`; tenant identity is never accepted from JSON-RPC parameters. The endpoint delegates task creation, update, execution and lookup to the existing Control invocation layer, preserving tool policy, audit records, tenant partitioning and idempotency.

A new `SendMessage` creates a task and starts a run. A follow-up message can include `message.taskId`; the adapter verifies the task in the authenticated tenant, appends the instruction to its goal and starts a new run. `message.contextId` is stored as tenant-scoped task metadata. `GetTask` expects the internal task id in `params.id`. `ListTasks` returns the most recent 500 tasks with page-size and status/context filtering. Result artifacts are bounded to 30,000 characters.

Set `A2A_PUBLIC_URL` to the externally reachable service origin when the service runs behind a reverse proxy. The Agent Card endpoint is available for direct configuration; the root well-known discovery route is not yet mounted. No deployment or environment changes are performed by this code change.
