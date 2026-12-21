// scripts/fleet-readiness-smoke.js
// Run: node scripts/fleet-readiness-smoke.js
// Validates multi-agent fleet + swarm + learning + obs + domain + safety modules.

import { migrate, closeDb } from '../database/index.js';
import { ensureDirs } from '../config/index.js';

const results = [];

function check(name, fn) {
  try {
    const value = fn();
    results.push({ name, ok: true, detail: summarize(value) });
  } catch (err) {
    results.push({ name, ok: false, error: err.message });
  }
}

async function checkAsync(name, fn) {
  try {
    const value = await fn();
    results.push({ name, ok: true, detail: summarize(value) });
  } catch (err) {
    results.push({ name, ok: false, error: err.message });
  }
}

function summarize(v) {
  if (v == null) return null;
  if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') return v;
  if (Array.isArray(v)) return `array(${v.length})`;
  if (typeof v === 'object') {
    const keys = Object.keys(v).slice(0, 8);
    return `{${keys.join(',')}}`;
  }
  return typeof v;
}

async function main() {
  ensureDirs();
  migrate();

  // Core fleet
  const fleet = await import('../agents/fleet.js');
  check('fleet.getAgentCount', () => fleet.getAgentCount());
  check('fleet.listAgents', () => fleet.listAgents().length);
  check('fleet.getFleetStatus', () => fleet.getFleetStatus().totalAgents);
  check('fleet.planWithFleet', () => fleet.planWithFleet({ goal: 'website for client' }).planId);

  // Boot continuous
  const boot = await import('../agents/boot-continuous.js');
  check('boot.bootContinuousAgents', () => boot.bootContinuousAgents().registered);

  // Swarm
  const swarm = await import('../agents/swarm.js');
  check('swarm.planWithSwarm', () => swarm.planWithSwarm({ goal: 'landing page for fintech Dar' }).finalPlan);

  // Learning
  const learn = await import('../agents/learning/index.js');
  check('learn.suggestPattern', () => learn.suggestPatternForGoal('website proposal'));
  check('learn.calibrate', () => learn.calibrateAction({ confidence: 0.4 }));
  check('learn.classifyFailure', () => learn.classifyFailure({ error: 'selector not found' }));

  // Health
  const health = await import('../agents/health.js');
  check('health.runFleetHealthCheck', () => health.runFleetHealthCheck().healthy !== undefined);
  check('health.runFleetEvaluation', () => health.runFleetEvaluation().score);

  // Memory
  const memory = await import('../agents/memory.js');
  check('memory.getSecondBrainSnapshot', () => memory.getSecondBrainSnapshot());

  // Observability
  const tracing = await import('../observability/tracing.js');
  check('obs.startTrace', () => {
    const t = tracing.startTrace({ journeyId: 'smoke-trace', name: 'smoke' });
    tracing.endTrace(t.traceId);
    return t.traceId;
  });
  const dash = await import('../observability/dashboard.js');
  check('obs.getLiveDashboard', () => dash.getLiveDashboard().fleet.totalAgents);

  // Domain
  const tenders = await import('../domain/tenders.js');
  check('domain.listTenders', () => tenders.listTenders({ limit: 5 }));
  const mm = await import('../domain/mobile-money.js');
  check('domain.mobileMoney.providers', () => mm.listProviders('TZ').length);
  const dual = await import('../domain/dual-brain.js');
  check('domain.detectLanguage', () => dual.detectLanguage('Habari, naomba bei'));

  // Safety
  const dry = await import('../safety/dry-run.js');
  await checkAsync('safety.runDryRunJourney', () => dry.runDryRunJourney({ goal: 'smoke dry run' }));
  const kill = await import('../safety/kill-switch.js');
  check('safety.isGlobalKillActive', () => kill.isGlobalKillActive());
  const perm = await import('../safety/permissions.js');
  check('safety.agentMayUseTool', () => perm.agentMayUseTool('browser-core', 'browser.open').allow);

  // Miracle
  const twin = await import('../miracle/client-twin.js');
  check('miracle.clientTwin', () => twin.getOrCreateTwin({ clientId: 'smoke-client', name: 'Smoke Co' }).id);
  const radar = await import('../miracle/opportunity-radar.js');
  check('miracle.radar', () => radar.runOpportunityRadar({ limit: 3 }).count >= 0);
  const model = await import('../miracle/model-router.js');
  check('miracle.routeModel', () => model.routeModel('planning').tier);

  // Cloudflare contracts
  const cf = await import('../cloudflare/runtime.js');
  check('cloudflare.architecture', () => cf.getCloudflareArchitecture().queues.length);

  // Control tool registration surface
  const control = await import('../control/index.js');
  check('control.listRegisteredTools', () => {
    const tools = control.listRegisteredTools();
    const needed = [
      'fleet.status', 'swarm.plan', 'obs.dashboard', 'domain.tenders.list',
      'safety.dry_run', 'miracle.radar.run', 'sdk.create_agent',
    ];
    const missing = needed.filter((t) => !tools.includes(t));
    if (missing.length) throw new Error(`missing tools: ${missing.join(', ')}`);
    return tools.length;
  });

  const failed = results.filter((r) => !r.ok);
  const passed = results.filter((r) => r.ok);

  console.log(JSON.stringify({
    ok: failed.length === 0,
    passed: passed.length,
    failed: failed.length,
    results,
  }, null, 2));

  closeDb();
  process.exit(failed.length === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('[readiness] fatal:', err);
  process.exit(1);
});
