# Nexora Preview autonomous fleet

This directory is the source of truth for the Preview-only Cloudflare Queue consumer.

## Runtime

- 90 registered specialist agent IDs.
- 30 continuous agents with explicit cron expressions.
- Five-minute Cloudflare Cron trigger evaluates schedules; global monitors are staggered across minute slots.
- 18 worldwide research and market monitors use public open-web sources.
- 16 rotating regions: US, GB, CA, AU, IN, SG, ZA, NG, KE, TZ, AE, DE, FR, JP, BR and MX.
- Global procurement monitors use the official TED Search API (no API key) for active EU IT, software, web, marketing and research service notices.
- Other global monitors use GDELT Global News API, DuckDuckGo HTML Search, Bing Search RSS and Google News RSS fallbacks.
- A 15-second shared research throttle and 180-second retry backoff protect providers from bursts and 429/503 responses.
- KV persistence for source evidence, agent state, idempotent jobs, drafts and audit events.
- Nine deterministic quality/safety layers for each qualified opportunity: supervisor, market fit, buyer-persona verification, lead scoring, proposal preparation, outreach preparation, content QA, security gate and evaluation.

## Safety and limitations

- Only public source-linked evidence is stored.
- A result must contain a Nexora service-fit signal and a buying-intent or growth signal.
- Draft recipients are never guessed.
- Drafts remain PENDING_HUMAN_APPROVAL; outbound status is NOT_SENT.
- The fleet Worker has no outbound email, Telegram, social publishing or payment tool.
- The 60 non-continuous specialist agents remain dispatchable but are blocked until their domain-specific data connectors and tenant scopes are configured. The 90-agent registry does not mean all 90 run continuously.
- Preview only. Do not deploy this config to Production.

## Verification

Run: node --test cloudflare/tests/fleet-consumer.test.mjs cloudflare/tests/telegram-preview-isolation.test.mjs
