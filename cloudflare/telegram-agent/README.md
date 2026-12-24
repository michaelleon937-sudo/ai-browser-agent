# Telegram Agent Worker

This directory contains the Preview Telegram webhook worker. It delegates every customer message to the Chief Communications Manager through the `ABA` service binding before any response is sent.

## Active catalogue

- 34 active Nexora services across Website & Commerce (8), AI & Automation (10), Growth Intelligence (8) and Business Operations (8).
- 30 owner-approved TZS price entries are emitted only by the deterministic `PRICES` guard.
- Business Website Factory, Landing Page Studio, SEO Optimization and Local SEO are quote-only; the bot must never invent a price.
- `SERVICE_REQUIREMENTS` contains the first-pass intake fields for all 34 services. The manager asks for missing information one item at a time.
- Creative Studio, logo/branding, standalone video and standalone 3D services are not offered.

## Safety and execution

- Standard fixed-price enquiries may be answered with the exact owner-approved price. Discounts, quote-only services, payments, refunds, complaints, deadlines and commitments remain owner-approval gated.
- The manager may capture a lead and customer requirements, but customer chat does not trigger unpaid website generation. A separate owner-approved order/payment gate is required before execution.
- Manager outage fails closed to the owner queue; there is no local-model customer reply fallback.
- Customer messages are stored per tenant/customer. Do not log secrets or include credentials in a brief.
- The Website Factory renderer produces a private multi-page preview with safe structured data, escaped content, CSS 3D/motion and per-page desktop visual QA. Preview is not a public launch or final handover.

## Bindings

- `ABA` — service binding to `ai-browser-agent-preview`.
- `DB` — existing Telegram D1 database.
- Existing secrets are retained by Cloudflare; values are never committed.

The active Worker must be deployed to the dedicated Preview target only. Do not point the bot at Production without explicit production-readiness approval.
