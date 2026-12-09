# Distributed agent federation

The outbound federation client adds A2A 1.0 delegation alongside the existing inbound Control/A2A gateway.

## Trust and safety

- Peers are platform-configured; model output, tenant requests, browser content, and Agent Cards cannot register peers or choose arbitrary destinations.
- Each peer requires HTTPS, an explicit capability allowlist, and a bearer credential from trusted configuration.
- The Agent Card must advertise JSON-RPC A2A 1.0. Its endpoint must remain on the exact configured peer origin. Redirects are rejected.
- Advertised skills are intersected with the configured capability allowlist.
- Every RPC requires trusted tenant context and a signed tenant token from the host application. Task submission and cancellation require stable idempotency keys.
- Responses are size-bounded and correlated to the JSON-RPC request ID. Remote artifacts remain untrusted and require local verification before completion.

## Usage

Instantiate the federation client during trusted application startup with a static peer list, secret-backed peer credentials, and the existing tenant-token signer. Discover configured peers during readiness checks. Call runTask only from a tenant-scoped orchestration context and derive its idempotency key from the parent task and delegated step.

The module does not auto-register peers, execute remote code locally, bypass Control policy, or grant remote agents access to local tools. Remote agents must independently enforce signed tenant tokens and approval policies.

## Operational status

This is an opt-in transport foundation. No external peer is configured by default, and no remote customer work is dispatched until a peer is explicitly allowlisted and its credentials are provisioned in a non-production environment.
