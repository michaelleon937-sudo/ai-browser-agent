# Nexora Preview autonomous fleet

This directory is the source of truth for the Preview-only Cloudflare Queue consumer.

## Runtime

- 90 registered specialist agent IDs.
- 30 explicit agent Cron schedules, evaluated by a five-minute Cloudflare Cron trigger and dispatched through the Preview Queue.
- 19 global public-research monitors have dedicated query maps; the remaining scheduled entries include internal health and business-process tasks.
- 16 rotating regions: US, GB, CA, AU, IN, SG, ZA, NG, KE, TZ, AE, DE, FR, JP, BR and MX.
- Public discovery providers: GDELT Global News API, DuckDuckGo HTML Search, Bing Search RSS and Google News RSS. Procurement monitors also use the no-key TED Search API and World Bank Procurement Notices API.
- Provider fallback continues when a source returns no qualified buyer-intent results. Successful empty scans are recorded as completed; Queue retries are reserved for full provider outages. A 15-second shared throttle and retry backoff protect providers from bursts and 429/503 responses.
- Procurement notices must have a future deadline or be published within 90 days. TED CPV scope is restricted to website design, market research, advertising/marketing and marketing-management services.
- A result must contain both a Nexora catalog service-fit signal and explicit purchase/procurement intent. Generic agency/vendor/hiring terms do not qualify by themselves; recruitment and sponsorship posts are excluded.
- KV persists source-linked evidence, agent state, idempotent jobs, drafts and audit events.
- Nine deterministic quality/safety layers run on qualified opportunities: supervisor, market fit, buyer-persona verification gate, lead scoring, proposal preparation, outreach preparation, content QA, security gate and evaluation.

## Safety and readiness boundaries

- Only public source-linked evidence is stored. Legacy false positives and stale procurement notices were marked DISQUALIFIED, removed from active opportunity/draft indexes, and preserved in the disqualified archive with audit records. No outbound communications were sent.
- Draft recipients are never guessed. Drafts require human approval and remain NOT_SENT.
- The fleet Worker has no outbound email, Telegram, social publishing or payment capability.
- The 90-agent registry is not a claim that all 90 are continuously operational. Thirty agents have Cron definitions; 19 have public-discovery query maps. Other specialists need their domain-specific data sources or customer-tenant connections before they can truthfully execute.
- Telegram Preview is a separate Worker bound only to `telegram-agent-preview-db` and `ai-browser-agent-preview`; Preview and dry-run flags are true and outbound is false. It has no copied Production Telegram credentials and remains fail-closed until separate Preview credentials are configured.
- Preview only. Do not deploy this configuration to Production.

## Verification

- Fleet and Telegram Preview local Node checks: 24 tests passed, 0 failed.
- Syntax checks passed for the fleet Worker, restored Production Telegram Worker and isolated Telegram Preview Worker.
- CircleCI pipeline 14 was blocked before job execution because the free plan had no credits; no paid upgrade or top-up was made.

Run locally: `node --test cloudflare/tests/fleet-consumer.test.mjs cloudflare/tests/telegram-preview-isolation.test.mjs`
