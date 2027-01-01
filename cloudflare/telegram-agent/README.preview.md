# Telegram Preview Worker

This is a separate Preview-only Worker. The Production file remains cloudflare/telegram-agent/worker.js.

- Worker name: telegram-agent-preview
- URL: https://telegram-agent-preview.michaelleon937.workers.dev
- D1: telegram-agent-preview-db (new, empty, isolated)
- Service binding: ai-browser-agent-preview
- NEXORA_PREVIEW_MODE=true
- NEXORA_PREVIEW_DRY_RUN=true
- NEXORA_OUTBOUND_ENABLED=false
- No Production D1 binding, no Production service binding and no Telegram secrets are copied.

The Preview Worker is deployed and fail-closed. It does not accept webhook POSTs until a separate Preview WEBHOOK_SECRET is configured. It cannot send Telegram messages because the bot token is intentionally absent and outbound flags are disabled. A separate Preview bot token, owner chat ID and webhook secret are required before inbound customer communication can be enabled.

Do not deploy this config to Production.
