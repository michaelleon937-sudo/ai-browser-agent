#!/usr/bin/env node
// agent/main.js
// Top-level entrypoint. Boots the dashboard, scheduler, multi-agent fleet continuous agents, and optional browser session.
import { ensureDirs, config } from '../config/index.js';
import { migrate, closeDb } from '../database/index.js';
import { startDashboard } from '../monitoring/dashboard.js';
import { startScheduler, stopScheduler } from '../scheduler/index.js';
import { notify } from '../notifications/index.js';
import browser from '../browser/index.js';
import { installInboundEmailWebhook } from '../integrations/inbound-webhook.js';
import { installCloudMailinOutboundEventsWebhook } from '../integrations/cloudmailin-events-webhook.js';
import { processApprovedEmailReplies } from '../integrations/email-reply-workflow.js';
import { runProductionIntelligenceSmoke } from '../scripts/production-intelligence-smoke.js';
import { bootContinuousAgents } from '../agents/boot-continuous.js';
import { getAgentCount } from '../agents/fleet.js';

async function main() {
  ensureDirs();
  migrate();

  // Multi-agent fleet: register continuous/passive agents as scheduled tasks
  try {
    const boot = bootContinuousAgents();
    const counts = getAgentCount();
    console.log(`[main] Multi-agent fleet ready: ${counts.total} agents (${counts.continuous} continuous, ${counts.active} active). Boot registered ${boot.registered} continuous tasks.`);
  } catch (err) {
    console.error('[main] fleet boot failed (non-fatal):', err?.message || err);
  }

  const server = await startDashboard();
  installInboundEmailWebhook(server);
  installCloudMailinOutboundEventsWebhook(server);
  startScheduler();
  runProductionIntelligenceSmoke().catch((err) => {
    console.error('[cert-smoke] unexpected failure:', err?.message || err);
  });

  const emailApprovalPoller = setInterval(() => {
    processApprovedEmailReplies().catch((err) => {
      console.error('[email-reply] approval poll failed:', err?.message || err);
    });
  }, 15_000);

  const heartbeat = setInterval(() => {
    notify({
      level: 'debug',
      subject: 'agent-heartbeat',
      body: `uptime ${Math.round(process.uptime())}s`,
    }).catch(() => {});
  }, 60 * 60 * 1000);

  console.log(`[main] ai-browser-agent running. Dashboard on http://${config.dashboard.host}:${config.dashboard.port}`);

  const shutdown = async (signal) => {
    console.log(`\n[main] received ${signal}, shutting down…`);
    clearInterval(heartbeat);
    clearInterval(emailApprovalPoller);
    stopScheduler();
    try { await browser.close(); } catch {}
    try { closeDb(); } catch {}
    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  process.on('uncaughtException', (err) => {
    console.error('[main] uncaughtException:', err);
    notify({ level: 'fatal', subject: 'uncaughtException', body: err.message }).catch(() => {});
  });
  process.on('unhandledRejection', (reason) => {
    console.error('[main] unhandledRejection:', reason);
    notify({ level: 'fatal', subject: 'unhandledRejection', body: String(reason) }).catch(() => {});
  });
}

main().catch((err) => {
  console.error('[main] boot failed:', err);
  process.exit(1);
});
