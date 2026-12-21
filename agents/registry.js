// agents/registry.js
// Multi-Agent Fleet Registry — single source of truth for all specialized and continuous agents.
// Designed to scale to 90+ agents (Leo Gujis style) while remaining controllable via Control Layer + Supervisor.

import { EXTRA_AGENTS } from './definitions-extra.js';
import { kv } from '../database/index.js';

/** Agent types */
export const AGENT_TYPES = Object.freeze({
  ACTIVE: 'active',           // runs on demand / task
  CONTINUOUS: 'continuous',   // always-on background (monitoring, news, clients)
  PASSIVE: 'passive',         // scheduled / event-triggered, low frequency
  ORCHESTRATOR: 'orchestrator', // manages other agents
});

/** Agent status */
export const AGENT_STATUS = Object.freeze({
  IDLE: 'idle',
  RUNNING: 'running',
  PAUSED: 'paused',
  ERROR: 'error',
  DISABLED: 'disabled',
});

/**
 * Core specialized agent definitions.
 * Expanded with EXTRA_AGENTS to approach 80–100 agents.
 */
const CORE_AGENTS = [
  // ─── Core Active Agents ───────────────────────────────────────────────
  {
    id: 'browser-core',
    name: 'Browser Core Agent',
    type: AGENT_TYPES.ACTIVE,
    description: 'Primary browser automation, navigation, extraction, interaction',
    capabilities: ['browser', 'research'],
    tools: ['browser_open', 'browser_inspect', 'browser_screenshot', 'browser_extract', 'browser_click', 'browser_type', 'browser_navigate'],
    priority: 10,
    continuous: false,
  },
  {
    id: 'research-core',
    name: 'Research Core Agent',
    type: AGENT_TYPES.ACTIVE,
    description: 'Web search, prospecting, opportunity analysis, competitive research',
    capabilities: ['research', 'browser'],
    tools: ['web_search', 'analyze_prospect', 'analyze_opportunity', 'save_prospect', 'save_opportunity'],
    priority: 9,
    continuous: false,
  },
  {
    id: 'creative-core',
    name: 'Creative Core Agent',
    type: AGENT_TYPES.ACTIVE,
    description: 'Graphic design, brand assets, presentations, visual generation',
    capabilities: ['creative'],
    tools: ['create_creative_project', 'generate_graphic', 'generate_presentation', 'visual_qa'],
    priority: 8,
    continuous: false,
  },
  {
    id: 'financial-core',
    name: 'Financial Analysis Agent',
    type: AGENT_TYPES.ACTIVE,
    description: 'Financial analysis, pricing, budget, ROI, commercial intelligence',
    capabilities: ['sales', 'crm'],
    tools: ['analyze_financials', 'pricing_model', 'roi_estimate'],
    priority: 8,
    continuous: false,
  },
  {
    id: 'outreach-core',
    name: 'Outreach & CRM Agent',
    type: AGENT_TYPES.ACTIVE,
    description: 'Outreach drafting, CRM updates, relationship management (approval-gated)',
    capabilities: ['relationship', 'crm', 'sales'],
    tools: ['build_outreach_draft', 'classify_message', 'update_crm'],
    priority: 7,
    continuous: false,
  },
  {
    id: 'website-core',
    name: 'Website Engine Agent',
    type: AGENT_TYPES.ACTIVE,
    description: 'Website generation, production QA, self-repair',
    capabilities: ['website', 'qa', 'repair'],
    tools: ['create_website_project', 'run_production_qa', 'self_repair'],
    priority: 8,
    continuous: false,
  },

  // ─── Orchestrator ─────────────────────────────────────────────────────
  {
    id: 'orchestrator-main',
    name: 'Main Orchestrator / Supervisor',
    type: AGENT_TYPES.ORCHESTRATOR,
    description: 'Classifies requests, plans journeys, selects capabilities, triggers specialized agents, manages repair & approval gates',
    capabilities: ['crm', 'sales', 'qa', 'delivery', 'repair'],
    tools: ['supervisor.classify', 'supervisor.plan', 'supervisor.run_journey', 'supervisor.capabilities'],
    priority: 100,
    continuous: true,
  },

  // ─── Continuous / Monitoring Agents (Leo-style passive) ───────────────
  {
    id: 'monitor-news',
    name: 'News Monitoring Agent',
    type: AGENT_TYPES.CONTINUOUS,
    description: 'Continuously monitors industry news, competitors, market signals',
    capabilities: ['research'],
    tools: ['web_search', 'browser_open'],
    schedule: '*/30 * * * *',
    continuous: true,
    priority: 5,
  },
  {
    id: 'monitor-clients',
    name: 'Client Health Monitoring Agent',
    type: AGENT_TYPES.CONTINUOUS,
    description: 'Monitors client websites, mentions, support signals, churn risk',
    capabilities: ['research', 'crm', 'relationship'],
    tools: ['browser_open', 'web_search', 'classify_message'],
    schedule: '0 */2 * * *',
    continuous: true,
    priority: 6,
  },
  {
    id: 'monitor-competitors',
    name: 'Competitor Intelligence Agent',
    type: AGENT_TYPES.CONTINUOUS,
    description: 'Tracks competitor pricing, launches, content, SEO changes',
    capabilities: ['research', 'browser'],
    tools: ['web_search', 'browser_open', 'browser_extract'],
    schedule: '0 */4 * * *',
    continuous: true,
    priority: 5,
  },
  {
    id: 'monitor-opportunities',
    name: 'Opportunity Radar Agent',
    type: AGENT_TYPES.CONTINUOUS,
    description: 'Scans for new RFPs, tenders, partnership signals, market openings',
    capabilities: ['research', 'sales'],
    tools: ['web_search', 'analyze_opportunity'],
    schedule: '0 */6 * * *',
    continuous: true,
    priority: 6,
  },

  // ─── Granular specialized agents ──────────────────────────────────────
  { id: 'pres-pitch', name: 'Pitch Deck Agent', type: AGENT_TYPES.ACTIVE, description: 'Creates investor/sales pitch decks', capabilities: ['creative', 'sales'], continuous: false, priority: 7 },
  { id: 'pres-report', name: 'Business Report Agent', type: AGENT_TYPES.ACTIVE, description: 'Generates structured business & market reports', capabilities: ['creative', 'research'], continuous: false, priority: 7 },
  { id: 'pres-social', name: 'Social Content Agent', type: AGENT_TYPES.ACTIVE, description: 'Social media graphics + copy packs', capabilities: ['creative'], continuous: false, priority: 6 },
  { id: 'fin-pricing', name: 'Pricing Strategy Agent', type: AGENT_TYPES.ACTIVE, description: 'Dynamic pricing & package recommendations', capabilities: ['sales'], continuous: false, priority: 7 },
  { id: 'fin-roi', name: 'ROI Calculator Agent', type: AGENT_TYPES.ACTIVE, description: 'ROI and value proposition modeling', capabilities: ['sales'], continuous: false, priority: 7 },
  { id: 'fin-cost', name: 'Cost Estimation Agent', type: AGENT_TYPES.ACTIVE, description: 'Project cost and margin estimation', capabilities: ['sales'], continuous: false, priority: 6 },
  { id: 'res-market', name: 'Market Sizing Agent', type: AGENT_TYPES.ACTIVE, description: 'TAM/SAM/SOM and market analysis', capabilities: ['research'], continuous: false, priority: 7 },
  { id: 'res-persona', name: 'Buyer Persona Agent', type: AGENT_TYPES.ACTIVE, description: 'Builds detailed buyer personas', capabilities: ['research', 'crm'], continuous: false, priority: 6 },
  { id: 'res-seo', name: 'SEO Intelligence Agent', type: AGENT_TYPES.ACTIVE, description: 'Keyword, SERP, content gap analysis', capabilities: ['research', 'browser'], continuous: false, priority: 6 },
  { id: 'out-linkedin', name: 'LinkedIn Outreach Agent', type: AGENT_TYPES.ACTIVE, description: 'LinkedIn message drafting & sequencing (approval-gated)', capabilities: ['relationship'], continuous: false, priority: 6 },
  { id: 'out-email', name: 'Email Sequence Agent', type: AGENT_TYPES.ACTIVE, description: 'Multi-step email sequences (draft only)', capabilities: ['relationship'], continuous: false, priority: 6 },
  { id: 'out-followup', name: 'Follow-up Cadence Agent', type: AGENT_TYPES.PASSIVE, description: 'Tracks and suggests timely follow-ups', capabilities: ['relationship', 'crm'], schedule: '0 9 * * *', continuous: true, priority: 5 },
  { id: 'mon-tech-news', name: 'Tech News Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'AI, SaaS, Cloud news radar', capabilities: ['research'], schedule: '*/45 * * * *', continuous: true, priority: 4 },
  { id: 'mon-design-trends', name: 'Design Trends Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'UI/UX, branding, creative trends', capabilities: ['research', 'creative'], schedule: '0 */3 * * *', continuous: true, priority: 4 },
  { id: 'mon-africa-biz', name: 'Africa Business Opportunities Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'East Africa / Tanzania business signals, tenders, partnerships', capabilities: ['research', 'sales'], schedule: '0 */4 * * *', continuous: true, priority: 6 },
  { id: 'mon-client-mentions', name: 'Client Mentions Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Brand & client mention tracking across web', capabilities: ['research', 'crm'], schedule: '0 */2 * * *', continuous: true, priority: 5 },
];

export const AGENT_DEFINITIONS = [...CORE_AGENTS, ...EXTRA_AGENTS];

// Runtime state is cached in-process and persisted across restarts in SQLite KV.
const runtimeState = new Map();
const RUNTIME_PREFIX = 'fleet:runtime:';

function persistRuntime(agentId, runtime) {
  try {
    kv.set(`${RUNTIME_PREFIX}${agentId}`, {
      status: runtime.status,
      lastRunAt: runtime.lastRunAt,
      errorCount: runtime.errorCount,
      runsTotal: runtime.runsTotal,
      consecutiveFailures: runtime.consecutiveFailures,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn(`[fleet] runtime state persistence unavailable for ${agentId}:`, err?.message || err);
  }
}

function ensureRuntime(agentId) {
  if (!runtimeState.has(agentId)) {
    let persisted = {};
    try { persisted = kv.get(`${RUNTIME_PREFIX}${agentId}`) || {}; } catch { /* DB may not be initialized yet */ }
    runtimeState.set(agentId, {
      status: persisted.status || AGENT_STATUS.IDLE,
      lastRunAt: persisted.lastRunAt || null,
      lastResult: null,
      errorCount: Number(persisted.errorCount) || 0,
      runsTotal: Number(persisted.runsTotal) || 0,
      consecutiveFailures: Number(persisted.consecutiveFailures) || 0,
    });
  }
  return runtimeState.get(agentId);
}

/**
 * List all registered agents with current runtime status.
 */
export function listAgents({ type, continuous, status } = {}) {
  return AGENT_DEFINITIONS
    .filter((a) => {
      if (type && a.type !== type) return false;
      if (continuous !== undefined && Boolean(a.continuous) !== continuous) return false;
      return true;
    })
    .map((def) => {
      const rt = ensureRuntime(def.id);
      return {
        ...def,
        status: rt.status,
        lastRunAt: rt.lastRunAt,
        runsTotal: rt.runsTotal,
        errorCount: rt.errorCount,
      };
    })
    .filter((a) => !status || a.status === status);
}

export function getAgent(agentId) {
  const def = AGENT_DEFINITIONS.find((a) => a.id === agentId);
  if (!def) return null;
  const rt = ensureRuntime(agentId);
  return { ...def, ...rt };
}

export function getAgentCount() {
  return {
    total: AGENT_DEFINITIONS.length,
    active: AGENT_DEFINITIONS.filter((a) => a.type === AGENT_TYPES.ACTIVE).length,
    continuous: AGENT_DEFINITIONS.filter((a) => a.continuous).length,
    orchestrators: AGENT_DEFINITIONS.filter((a) => a.type === AGENT_TYPES.ORCHESTRATOR).length,
  };
}

export function setAgentStatus(agentId, status, extra = {}) {
  const rt = ensureRuntime(agentId);
  rt.status = status;
  if (extra.lastRunAt) rt.lastRunAt = extra.lastRunAt;
  if (extra.lastResult !== undefined) rt.lastResult = extra.lastResult;
  if (status === AGENT_STATUS.ERROR) {
    rt.errorCount += 1;
    rt.consecutiveFailures += 1;
  } else if (status === AGENT_STATUS.IDLE || status === AGENT_STATUS.RUNNING) {
    rt.consecutiveFailures = 0;
  }
  if (status === AGENT_STATUS.RUNNING) rt.runsTotal += 1;
  persistRuntime(agentId, rt);
  return rt;
}

/**
 * Find agents that can handle a given capability or goal.
 */
export function findAgentsForCapability(capability) {
  return listAgents().filter((a) => (a.capabilities || []).includes(capability));
}

export function findAgentsForGoal(goal = '') {
  const g = String(goal).toLowerCase();
  return listAgents().filter((a) => {
    if (a.capabilities?.some((c) => g.includes(c))) return true;
    if (a.description?.toLowerCase().includes(g.slice(0, 40))) return true;
    return false;
  }).sort((a, b) => (b.priority || 0) - (a.priority || 0));
}

export { AGENT_DEFINITIONS as ALL_AGENTS };
