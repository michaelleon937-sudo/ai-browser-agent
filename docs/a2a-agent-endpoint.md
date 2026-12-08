# A2A agent endpoint

The agent exposes an A2A 1.0 JSON-RPC endpoint through the existing Control API.

- Standard Agent Card discovery: `GET /.well-known/agent-card.json`
- Direct Agent Card URL: `GET /api/control/v1/a2a/agent-card`
- JSON-RPC endpoint: `POST /api/control/v1/a2a`
- Protocol binding: JSON-RPC 2.0, A2A protocol version 1.0
- Implemented methods: `SendMessage`, `GetTask`, `ListTasks`
- Legacy 0.3 method aliases: `message/send`, `tasks/get`, `tasks/list`
- Streaming, push notifications, extended cards and cancellation is implemented through cooperative CancelTask handling; streaming, push notifications and extended cards remain unsupported.

Authentication uses the existing Control API bearer token. In multi-tenant mode, requests must also include a valid HMAC-signed `X-Nexora-Tenant-Token`; tenant identity is never accepted from JSON-RPC parameters. The endpoint delegates task creation, update, execution and lookup to the existing Control invocation layer, preserving tool policy, audit records, tenant partitioning and idempotency.

A new `SendMessage` creates a task and starts a run. A follow-up message can include `message.taskId`; the adapter verifies the task in the authenticated tenant, rejects continuation while a run is active, appends the instruction to its goal and starts a new run. `message.contextId` is stored as tenant-scoped task metadata. `GetTask` expects the internal task id in `params.id`. `ListTasks` returns the most recent 500 tasks with page-size and status/context filtering. Result artifacts are bounded to 30,000 characters.

Set `A2A_PUBLIC_URL` to the externally reachable service origin when the service runs behind a reverse proxy. The root well-known card and direct card route are public; task operations remain protected by Control bearer authentication and tenant identity validation. No deployment or environment changes are performed by this code change.
