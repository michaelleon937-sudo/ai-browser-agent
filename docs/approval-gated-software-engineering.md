# Approval-gated autonomous software engineering

The agent loop exposes `supervisor_execute_objective` as a model tool. It accepts an explicit dependency-aware plan and always enters the human-approval queue before execution, even when the general browser approval setting is disabled. The executor validates the proposed steps against the registered specialist/tool catalog and derives per-step approvals only from the exact plan that the human approved.

## Execution path

`USER GOAL → MODEL PLAN → HUMAN APPROVAL → PLAN VALIDATION → SPECIALIST TASK GRAPH → GITHUB CI → INDEPENDENT QA → DRAFT PR`

The `software_engineering` specialist exposes:

- `github.inspect_repository` and `github.read_file` for read-only discovery
- `github.create_repair_branch` to create `repair/<slug>` from the repository's actual default branch
- `github.modify_file` to create/update files only on a `repair/*` branch; force writes are rejected
- `github.run_tests` to dispatch the Verify workflow only on a `repair/*` branch, with explicit approval
- `github.get_test_results` for branch- and dispatch-time-scoped polling
- `github.create_pull_request` to open draft PRs only; it reuses an existing open PR and never merges

The task graph injects the repair branch returned by the branch-creation step into dependent edit, CI and PR steps. CI polling is bounded to three minutes. A required CI result must be completed with conclusion `success`; otherwise the task graph fails and dependent PR creation is not executed. Independent QA also rejects non-success CI evidence and any non-draft/merged PR result.

## Approval and safety boundaries

- The outer `supervisor_execute_objective` call requires a human approval decision.
- GitHub branch creation, file writes, CI dispatch and PR creation each remain marked as approval-required specialist tools.
- Repair branches are based on the repository's actual default branch; the default branch is never modified by these tools.
- No merge, production deploy, secret mutation, customer communication, payment or purchase tool is exposed by this specialist.
- CI dispatch is an explicit approval-gated action because it consumes GitHub Actions compute.
- The natural-language software-engineering fallback fails closed unless a planning-capable provider is configured or an explicit validated plan is supplied. The production AI provider selector already rejects the stub provider and unknown provider names.

## Runtime prerequisites

The agent deployment needs a supported non-stub `AI_PROVIDER` and its corresponding credential, plus a GitHub token with repository read/write and workflow-dispatch permissions, and the intended `GITHUB_OWNER` / `GITHUB_REPO`. These must be configured through the deployment's secret manager; never paste credentials into a prompt. This code change does not read, create or modify deployment secrets.

## A2A interoperability

The HTTP adapter implements A2A 1.0 JSON-RPC `SendMessage`, `GetTask` and `ListTasks`, with the standard `/.well-known/agent-card.json` discovery route. Streaming, push notifications and `CancelTask` are not currently implemented.
