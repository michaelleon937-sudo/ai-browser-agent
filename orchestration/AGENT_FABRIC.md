# Specialist execution fabric

The objective runner composes existing domain modules; it does not start independent model processes. The registry is the authoritative in-process directory of specialist profiles and their explicitly allowed tool handlers.

## Runtime contracts

- `createAgentRegistry()` registers specialists with an ID, capability list, explicit `allowedTools`, a handler for every allowed tool, a per-specialist concurrency ceiling, and optional approval requirements.
- `resolve({ capability, tool })` only selects a specialist that declares both the requested capability and tool.
- `execute(agentId, tool, args, context)` enforces the tool allowlist, concurrency ceiling, and explicit approval boundary before invoking a handler.
- `validateTaskGraph()` rejects empty graphs, duplicate IDs, missing dependencies, self-dependencies, and cycles.
- `runTaskGraph()` schedules independent tasks concurrently, honors dependencies and per-agent concurrency, bounds retries, propagates cancellation to work that has not started, and emits checkpoint snapshots.
- `runObjective()` uses the specialist registry and task-graph runner. The control surface exposes this through `supervisor.execute_objective`, which itself requires `approved=true` and is marked mutating/approval-required by control policy. Supplying `input.plan` allows a structured plan to be executed without relying on the default objective classifier.

## Checkpoint and resume

When `runObjective()` receives a valid `taskId`, each graph checkpoint is written to that task's existing `metadata_json.objectiveExecution` field. The saved record includes the effective plan and node states. Resume with `{ taskId, resume: true }`; successful nodes are retained and unfinished/failed/blocked nodes become runnable again. An approval-gated node remains paused until its ID is included in `approvedStepIds` on resume. Approval-gated handlers are not invoked until explicit approval is present in the execution context.

Callers can also supply `input.resumeFrom` and `options.onCheckpoint` for an external durable store. Checkpoint callback failures are surfaced rather than silently treated as durable success.

## Current built-in specialist coverage

The registry currently wraps existing client-intelligence, presentation, revenue-intelligence, customer-360, opportunity-radar, follow-up, business-analysis, website-sample, and creative-brief modules. Website work creates a local `SPECULATIVE_SAMPLE`; creative work creates and validates a structured brief. Neither workflow publishes, deploys, sends, charges, or renders an external deliverable.

The registry supports dynamic registration by trusted in-process code, but it does not yet auto-generate executable specialist code or isolate handlers in separate OS/container sandboxes. The default planner remains a bounded deterministic classifier; externally generated structured plans can be passed to `runObjective()` and are validated before execution. A2A network transport, autonomous code-writing workspaces, and desktop/mobile computer-use adapters are not certified by this change.
