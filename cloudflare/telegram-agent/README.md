# Telegram Agent Worker Source

This directory is the version-controlled source for the deployed `telegram-agent` Cloudflare Worker.

## Modules
- `worker.js` — Telegram webhook, D1 persistence, owner approvals, and delegation to the Chief Communications Manager.
- `site.js` — customer website preview intake, sanitization, rendering, and photo serving.

## Required bindings
- `ABA` — service binding to `ai-browser-agent-preview` (the target must have `POST /api/telegram/manage` installed).
- `DB` — existing Telegram D1 database.
- Secrets retained by the deployed Worker: `GEMINI_API_KEY`, `HUB_TOKEN`, `OWNER_CHAT_ID`, `TELEGRAM_BOT_TOKEN`, `WEBHOOK_SECRET`. Do not commit secret values.

## Safety behavior
- Customer messages are routed to the Chief Communications Manager before website-builder delegation.
- If the manager is unavailable, the message is held for the owner; the local fallback model does not answer customers.
- Sensitive topics remain owner-approval gated.
- Website Factory and Landing Page prices remain unquoted until the owner confirms them.
- Website pages are previews; do not claim a paid order or final delivery from an intake message.

The Worker version deployed on 2026-12-24 is annotated `telegram-manager-first-20261224`.
