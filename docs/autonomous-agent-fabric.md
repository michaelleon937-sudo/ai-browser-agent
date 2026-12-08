# Autonomous Agent Fabric

## Objective lifecycle

`runObjective` uses a model-backed planning contract when the configured provider supports it. Cloudflare Workers AI and OpenAI-compatible providers return a proposed task DAG through the `submit_objective_plan` function. The proposal is not executable until `buildObjectivePlanFromProposal` validates every tool against the local specialist registry, checks argument shape, validates unique IDs and dependency edges, enforces the work-step budget, and appends the platform-owned QA task.

The rule-based `planObjective` remains the deterministic fallback for the local stub provider and tests. A caller may inject `planGenerator` for controlled testing or a separately authorized planner.

## Execution and verification

Specialists execute only registered handlers. Independent tasks can run concurrently within global and per-specialist concurrency limits. Dependency failures block downstream work. The final `quality.verify` task depends on every work task and checks that each produced a non-empty structured artifact. Website samples must have a local preview path and remain `SPECULATIVE_SAMPLE`; creative deliverables must pass validation and remain unpublished/unrendered. A custom registry cannot remove the platform-owned QA specialist.

The browser agent's `task_complete` action is accepted only after a real successful tool step produced a non-empty observation and the completion result is non-empty. A control action cannot be used as its own evidence.

## Episodic memory

`agent_episodes` is stored in the current tenant's isolated SQLite database. The store retains the objective, objective class, planner type, bounded tool/status sequence, outcome status and a small QA summary. It deliberately does not retain raw tool arguments or full customer payloads. Prior episodes are ranked by objective-type and keyword relevance and passed to the model planner as historical evidence, never as instructions. Memory read/write errors are surfaced in the result but do not prevent otherwise safe task execution.

## Safety boundaries

- The stub AI provider is prohibited in production; unknown provider names fail closed.
- Model proposals can select only registered specialist tools.
- Payments, purchases, customer communications, production deployment and destructive operations are excluded from the objective-planning contract.
- Existing human-approval gates remain authoritative.
- These changes are limited to the feature branch and Preview/CI validation. No Production deployment or live customer action is part of this change.
