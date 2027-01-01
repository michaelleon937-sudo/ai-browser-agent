# Nexora Preview autonomous fleet

This directory is the source of truth for the Preview-only Cloudflare Queue consumer.

## Runtime

- 90 registered specialist agent IDs.
- 30 continuous agents with explicit cron expressions.
- 18 global research monitors using public open-web sources.
- 16 rotating regions: US, GB, CA, AU, IN, SG, ZA, NG, KE, TZ, AE, DE, FR, JP, BR and MX.
- Provider chain: GDELT Global News API, Bing News RSS, Google News RSS.
- KV persistence for source evidence, agent state, job idempotency, drafts and audit events.
- Nine deterministic quality/safety layers for each qualified opportunity: supervisor, market fit, buyer-persona verification, lead scoring, proposal preparation, outreach preparation, content QA, security gate and evaluation.

## Safety and limitations

- Only public source-linked evidence is stored.
- A result must contain a Nexora service-fit signal and a buying-intent or growth signal.
- Draft recipients are never guessed.
- Drafts remain PENDING_HUMAN_APPROVAL; outbound status is NOT_SENT.
- The fleet Worker has no outbound email, Telegram, social publishing or payment tool.
- Domain-specific agents remain blocked until their real data connectors and tenant scopes are configured. The 90-agent registry does not mean all 90 run continuously.
- Preview only. Do not deploy this config to Production.

## Verification

Run: node --test cloudflare/tests/fleet-consumer.test.mjs cloudflare/tests/telegram-preview-isolation.test.mjs
