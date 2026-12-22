# Nexora Fleet Preview Control

Tenant-scoped fleet API for the dedicated Cloudflare Preview Worker, backed by the existing ReplayGuard durable state interface.

Capabilities include fleet status and planning, Client Twin sync, Opportunity Radar import and scoring, communication drafts with human approval, profit-loop dry-runs, tenant event streaming, and per-tenant kill switches.

Safety invariants:
- Customer and opportunity records are partitioned by signed tenantId.
- The same 90-agent catalogue is loaded from the Node fleet registry.
- Dry-run is the default; scheduled jobs never invoke AI, Browser Rendering, messaging or payment providers.
- Real agent execution requires fleet:execute and an explicitly disabled tenant dry-run flag.
- Communication drafts remain unsent even after approval.
- Global kill/revive requires fleet:platform_admin; tenant kill/revive requires fleet:tenant_admin.

The dedicated Worker is named ai-browser-agent-fleet-preview and uses Preview-only credentials. The existing ai-browser-agent-preview Worker is not modified.
