// Preview-only control tools for the Cloudflare browser worker.
// These handlers plan, route, and record synthetic tenant state.
// They do not send outreach, charge money, deploy, or bypass approval.

import { AGENT_DEFINITIONS } from "../agents/catalogue.js";

export const PREVIEW_CONTROL_TOOLS = new Set([
  "supervisor.plan",
  "fleet.status",
  "fleet.list",
  "fleet.count",
  "fleet.plan",
  "miracle.twin.get",
  "miracle.twin.list",
  "miracle.twin.search",
  "miracle.twin.update",
  "miracle.radar.run",
  "miracle.radar.list",
  "miracle.auto_proposal",
  "miracle.proposal.get",
  "miracle.proposal.list",
  "miracle.heal_browser",
  "miracle.route_model",
  "website.compose",
  "swarm.debate",
]);

const MUTATING = new Set(["miracle.twin.update", "miracle.radar.run", "miracle.auto_proposal"]);
const buckets = new Map();

function fail(status, code, message) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function bucket(tenantId) {
  if (!buckets.has(tenantId)) {
    buckets.set(tenantId, { twins: new Map(), proposals: new Map(), radar: [], idempotency: new Map() });
  }
  return buckets.get(tenantId);
}

export function resetPreviewControlMemory() {
  buckets.clear();
}

function text(value, max) {
  return String(value ?? "").trim().slice(0, max);
}

function catalogue() {
  return AGENT_DEFINITIONS.map((agent) => ({
    id: agent.id,
    name: agent.name,
    type: agent.type,
    status: "idle",
    registryState: "REGISTERED",
    executionState: "IDLE",
    continuous: Boolean(agent.continuous),
    priority: agent.priority ?? null,
    capabilities: Array.isArray(agent.capabilities) ? agent.capabilities : [],
    schedule: agent.schedule || null,
    runsTotal: 0,
    lastRunAt: null,
  }));
}

function classifyObjective(objective) {
  const goal = objective.toLowerCase();
  if (/(seo|website|landing|redesign)/.test(goal)) return "WEBSITE_DELIVERY";
  if (/(research|competitor|market|prospect)/.test(goal)) return "RESEARCH";
  if (/(proposal|client|customer)/.test(goal)) return "CLIENT_REVENUE";
  return "GENERAL_BUSINESS";
}

function planSupervisor(args, tenantId) {
  const objective = text(args.objective || args.goal, 1500);
  if (objective.length < 5) throw fail(400, "invalid_arguments", "objective is required");
  const businessName = text(args.businessName, 200);
  const maxSteps = Math.max(2, Math.min(Number(args.maxSteps) || 6, 8));
  const type = classifyObjective(objective);
  const agents = catalogue();
  const pick = (capability) => agents.find((agent) => agent.capabilities.includes(capability))?.id || "supervisor";
  const steps = [
    { id: "step_context", tool: "client.intelligence", agentId: pick("crm"), capability: "client_intelligence", reason: "Read only the signed tenant context." },
    { id: "step_research", tool: "browser.extract", agentId: pick("browser"), capability: "browser", reason: "Research stays on the public browser runtime." },
    { id: "step_qa", tool: "quality.verify", agentId: pick("qa") || "supervisor", capability: "qa", reason: "Verify artifacts before any human approval." },
  ].slice(0, maxSteps);
  if (type === "RESEARCH") steps[1].tool = "research.cite";
  return {
    ok: true,
    runtime: "cloudflare-preview-control",
    tenantId,
    executed: false,
    operational: false,
    costTzs: 0,
    plan: {
      planId: crypto.randomUUID(),
      planner: "PREVIEW_SUPERVISOR",
      objective,
      businessName: businessName || null,
      objectiveType: type,
      steps,
      specialistCount: agents.length,
      executionPolicy: {
        bounded: true,
        denyByDefault: true,
        externalSendForbidden: true,
        deploymentForbidden: true,
        paymentForbidden: true,
        approvalBoundariesPreserved: true,
      },
    },
  };
}

function fleetStatus(tenantId) {
  const agents = catalogue();
  return {
    ok: true,
    runtime: "cloudflare-preview-control",
    tenantId,
    totalAgents: agents.length,
    activeAgents: agents.filter((agent) => agent.type === "active").length,
    continuousAgents: agents.filter((agent) => agent.continuous).length,
    runningAgents: 0,
    idleAgents: agents.length,
    killSwitchEngaged: false,
    operational: false,
    costTzs: 0,
    sendAllowed: false,
    persistence: "isolate-memory",
  };
}

function fleetPlan(args, tenantId) {
  const goal = text(args.goal || args.objective, 1000);
  if (goal.length < 5) throw fail(400, "invalid_arguments", "goal is required");
  const agents = catalogue();
  const selected = agents.filter((agent) => agent.capabilities.some((capability) => goal.toLowerCase().includes(capability))).slice(0, 8);
  const recommended = selected.length ? selected : agents.slice(0, 5);
  return {
    ok: true,
    tenantId,
    operational: false,
    costTzs: 0,
    plan: {
      planId: crypto.randomUUID(),
      goal,
      recommendedSequence: recommended.map((agent) => agent.id),
      agentCount: agents.length,
      sendAllowed: false,
    },
  };
}

const RADAR_FIXTURES = [
  {
    id: "synthetic-tz-ict-2026",
    title: "Synthetic preview: Tanzania public ICT notice",
    country: "TZ",
    sector: "technology",
    url: "https://www.example.com/preview/tanzania-ict-notice",
  },
  {
    id: "synthetic-ke-sme-2026",
    title: "Synthetic preview: Kenya SME supplier notice",
    country: "KE",
    sector: "business-services",
    url: "https://www.example.com/preview/kenya-sme-notice",
  },
];

function radarRun(args, tenantId) {
  const country = text(args.country, 8).toUpperCase();
  const limit = Math.max(1, Math.min(Number(args.limit) || 5, 10));
  const opportunities = RADAR_FIXTURES
    .filter((item) => !country || item.country === country)
    .slice(0, limit)
    .map((item) => ({
      ...item,
      evidenceClass: "synthetic_preview",
      liveScrape: false,
      outreachSent: false,
      tenantId,
    }));
  const store = bucket(tenantId);
  store.radar = opportunities;
  return {
    ok: true,
    tenantId,
    executionId: crypto.randomUUID(),
    count: opportunities.length,
    opportunities,
    evidenceClass: "synthetic_preview",
    liveProvider: null,
    outreachSent: false,
    operational: false,
    costTzs: 0,
  };
}

function upsertTwin(args, tenantId) {
  const clientId = text(args.clientId || args.id, 160);
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,159}$/.test(clientId)) throw fail(400, "invalid_arguments", "clientId is invalid");
  const store = bucket(tenantId);
  const current = store.twins.get(clientId) || { clientId, history: [], createdAt: new Date().toISOString() };
  const next = {
    ...current,
    name: text(args.name, 200) || current.name || clientId,
    country: text(args.country, 80) || current.country || null,
    sector: text(args.sector, 120) || current.sector || null,
    preferences: { ...(current.preferences || {}), ...(args.preferences && typeof args.preferences === "object" ? args.preferences : {}) },
    updatedAt: new Date().toISOString(),
    tenantId,
  };
  store.twins.set(clientId, next);
  return { ok: true, tenantId, twin: next, operational: false, costTzs: 0 };
}

function readTwin(args, tenantId) {
  const clientId = text(args.clientId || args.id, 160);
  const twin = bucket(tenantId).twins.get(clientId);
  if (!twin) throw fail(404, "twin_not_found", "No client twin exists for this tenant");
  return { ok: true, tenantId, twin };
}

function proposal(args, tenantId) {
  let url;
  try { url = new URL(String(args.websiteUrl || args.url || "")); } catch { throw fail(400, "invalid_arguments", "websiteUrl is required"); }
  if (!["http:", "https:"].includes(url.protocol)) throw fail(400, "invalid_arguments", "websiteUrl must be public http(s)");
  const clientName = text(args.clientName || args.businessName, 200);
  if (!clientName) throw fail(400, "invalid_arguments", "clientName is required");
  const observed = text(args.extractedText || args.researchText, 1000);
  const id = `proposal_${crypto.randomUUID()}`;
  const pack = {
    id,
    tenantId,
    clientName,
    websiteUrl: url.toString(),
    evidenceClass: observed ? "client_supplied" : "hypothesis",
    observedProblems: observed ? [observed.slice(0, 240)] : [],
    hypothesisProblems: observed ? [] : ["Primary call to action is not confirmed from a live capture"],
    recommendedServices: ["seo-optimization", "website-redesign"],
    outreachSent: false,
    sendAllowed: false,
    approvalRequired: true,
    operational: false,
    costTzs: 0,
    createdAt: new Date().toISOString(),
  };
  bucket(tenantId).proposals.set(id, pack);
  return { ok: true, tenantId, executionId: id, pack };
}

function heal(args, tenantId) {
  const errorText = text(args.error || "selector failed", 500);
  const textHint = text(args.textHint, 160);
  const pageText = text(args.pageText, 2000);
  const failedSelector = text(args.failedSelector, 200);
  const scriptedHit = Boolean(textHint) && pageText.includes(textHint);
  return {
    ok: true,
    tenantId,
    executionId: crypto.randomUUID(),
    executed: false,
    liveBrowserMutated: false,
    securityBypass: false,
    repairMode: "scripted_preview",
    diagnosis: {
      failureType: /timeout/i.test(errorText) ? "timeout" : "locator_miss",
      failedSelector: failedSelector || null,
      attempt: Number.isInteger(args.attempt) ? args.attempt : 0,
    },
    recovery: {
      actions: ["do_not_click_payment_controls", "try_text_locator", "stop_if_uncertain"],
      locators: [
        textHint ? { type: "text", value: textHint } : null,
        failedSelector ? { type: "css", value: failedSelector } : null,
      ].filter(Boolean),
      scriptedFixtureMatched: scriptedHit,
    },
    repaired: scriptedHit,
    operational: false,
    costTzs: 0,
  };
}

async function composeWebsite(args, env, tenantId) {
  const clientName = text(args.clientName || args.businessName, 120);
  const brief = text(args.brief, 1600);
  const industry = text(args.industry, 80) || "professional services";
  if (!clientName || brief.length < 12) throw fail(400, "invalid_arguments", "clientName and a brief of at least 12 characters are required");
  const geminiConfigured = typeof env.GEMINI_API_KEY === "string" && env.GEMINI_API_KEY.length >= 20;
  const workersAi = Boolean(env.AI && typeof env.AI.run === "function");
  if (!geminiConfigured && args.allowWorkersAiFallback !== true) {
    return {
      ok: false,
      code: "gemini_not_configured",
      tenantId,
      clientName,
      geminiUsed: false,
      workersAiConfigured: workersAi,
      provider: null,
      model: null,
      html: null,
      deployed: false,
      publicUrl: null,
      operational: false,
      costTzs: 0,
      blocker: "GEMINI_API_KEY is not set on the preview worker. Pass allowWorkersAiFallback true to use Workers AI, which will not be reported as Gemini.",
    };
  }
  const system = "You write one bespoke HTML document for a premium business website. Return only HTML. No markdown. No payment form. No invented testimonials. Include a contact form that posts to /api/enquiry.";
  let provider = "gemini";
  let model = "gemini-2.5-flash";
  let raw = "";
  if (geminiConfigured) {
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent", {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: `${system}\nClient: ${clientName}\nIndustry: ${industry}\nBrief: ${brief}` }] }],
        generationConfig: { maxOutputTokens: 1800, temperature: 0.7 },
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw fail(502, "gemini_failed", `Gemini returned HTTP ${response.status}`);
    const body = await response.json();
    raw = body?.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("") || "";
  } else {
    provider = "workers-ai";
    model = typeof env.AI_MODEL === "string" && env.AI_MODEL ? env.AI_MODEL : "@cf/openai/gpt-oss-20b";
    const result = await env.AI.run(model, {
      messages: [
        { role: "system", content: system },
        { role: "user", content: `Client: ${clientName}\nIndustry: ${industry}\nBrief: ${brief}` },
      ],
      max_tokens: 1200,
      temperature: 0.4,
    });
    raw = result?.choices?.[0]?.message?.content || result?.response || "";
  }
  const safeName = clientName.replace(/[<>&]/g, "");
  const html = /<html[\s>]/i.test(raw)
    ? raw
    : `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${safeName}</title></head><body><main><h1>${safeName}</h1><p>${brief.replace(/[<>&]/g, "")}</p><form method="post" action="/api/enquiry"><label>Name<input name="name" required></label><label>Message<textarea name="message" required></textarea></label><button type="submit">Send</button></form></main></body></html>`;
  return {
    ok: true,
    tenantId,
    clientName,
    industry,
    provider,
    model,
    geminiUsed: provider === "gemini",
    workersAiUsed: provider === "workers-ai",
    html,
    deployed: false,
    publicUrl: null,
    approvalRequired: true,
    operational: false,
    costTzs: 0,
  };
}

function scriptedFinding(role, task) {
  if (role === "research") return `Public facts still need a source URL before this task can be claimed: ${task.slice(0, 120)}`;
  if (role === "website-architect") return "One bespoke page, contact form posting to /api/enquiry, no shared template identity.";
  return "Do not mark the site delivered until a real browser render shows the form and no console errors.";
}

async function swarmDebate(args, env, tenantId) {
  const task = text(args.task, 800);
  if (task.length < 8) throw fail(400, "invalid_arguments", "task is required");
  const roles = ["research", "website-architect", "qa"];
  const workersAi = args.allowWorkersAiFallback === true && Boolean(env.AI && typeof env.AI.run === "function");
  const voices = [];
  for (const role of roles) {
    if (!workersAi) {
      voices.push({ role, provider: "scripted", geminiUsed: false, executed: false, finding: scriptedFinding(role, task) });
      continue;
    }
    const model = typeof env.AI_MODEL === "string" && env.AI_MODEL ? env.AI_MODEL : "@cf/openai/gpt-oss-20b";
    const result = await env.AI.run(model, {
      messages: [{ role: "user", content: `Role: ${role}. One sentence only. Task: ${task}` }],
      max_tokens: 80,
    });
    voices.push({
      role,
      provider: "workers-ai",
      model,
      geminiUsed: false,
      executed: true,
      finding: text(result?.choices?.[0]?.message?.content || result?.response || scriptedFinding(role, task), 400),
    });
  }
  return {
    ok: true,
    tenantId,
    task,
    voices,
    registeredAgents: catalogue().length,
    runningAgents: voices.filter((voice) => voice.executed).length,
    consensus: "Hold publication until Gemini or an approved Workers AI page passes browser QA.",
    geminiUsed: false,
    operational: false,
    costTzs: 0,
  };
}

function routeModel(args, env, tenantId) {
  const taskType = text(args.taskType, 40) || "default";
  const workersAi = Boolean(env.AI && typeof env.AI.run === "function");
  return {
    ok: true,
    tenantId,
    executionId: crypto.randomUUID(),
    route: {
      taskType,
      provider: workersAi ? "workers-ai" : "unavailable",
      model: typeof env.AI_MODEL === "string" ? env.AI_MODEL : null,
      tier: taskType === "planning" || taskType === "proposal" ? "strong" : "cheap",
      paidProviderInvoked: false,
    },
    workersAiConfigured: workersAi,
    estimatedCostTzs: 0,
    operational: false,
  };
}

export async function executePreviewControlTool(toolName, args, env, claims, request) {
  const tenantId = claims.tenantId;
  const store = bucket(tenantId);
  const idempotencyKey = request?.headers?.get?.("idempotency-key") || "";
  if (MUTATING.has(toolName)) {
    if (!/^[A-Za-z0-9._:-]{8,128}$/.test(idempotencyKey)) throw fail(400, "idempotency_key_required", "A stable idempotency key is required");
    const prior = store.idempotency.get(`${toolName}:${idempotencyKey}`);
    if (prior) return { ...prior, idempotentReplay: true };
  }
  let result;
  if (toolName === "supervisor.plan") result = planSupervisor(args, tenantId);
  else if (toolName === "fleet.status" || toolName === "fleet.count") result = fleetStatus(tenantId);
  else if (toolName === "fleet.list") result = { ok: true, tenantId, count: catalogue().length, agents: catalogue() };
  else if (toolName === "fleet.plan") result = fleetPlan(args, tenantId);
  else if (toolName === "miracle.twin.update") result = upsertTwin(args, tenantId);
  else if (toolName === "miracle.twin.get") result = readTwin(args, tenantId);
  else if (toolName === "miracle.twin.list" || toolName === "miracle.twin.search") {
    const query = text(args.query, 80).toLowerCase();
    const twins = [...bucket(tenantId).twins.values()].filter((twin) => !query || JSON.stringify(twin).toLowerCase().includes(query));
    result = { ok: true, tenantId, twins: twins.slice(0, 50) };
  } else if (toolName === "miracle.radar.run") result = radarRun(args, tenantId);
  else if (toolName === "miracle.radar.list") result = { ok: true, tenantId, opportunities: bucket(tenantId).radar, evidenceClass: "synthetic_preview" };
  else if (toolName === "miracle.auto_proposal") result = proposal(args, tenantId);
  else if (toolName === "miracle.proposal.get") {
    const pack = bucket(tenantId).proposals.get(text(args.id, 80));
    if (!pack) throw fail(404, "proposal_not_found", "No proposal exists for this tenant");
    result = { ok: true, tenantId, pack };
  } else if (toolName === "miracle.proposal.list") result = { ok: true, tenantId, packs: [...bucket(tenantId).proposals.values()].slice(0, 20) };
  else if (toolName === "miracle.heal_browser") result = heal(args, tenantId);
  else if (toolName === "miracle.route_model") result = routeModel(args, env, tenantId);
  else if (toolName === "website.compose") result = await composeWebsite(args, env, tenantId);
  else if (toolName === "swarm.debate") result = await swarmDebate(args, env, tenantId);
  else throw fail(403, "tool_not_enabled", "This tool is not enabled in the Cloudflare browser execution runtime");
  if (MUTATING.has(toolName)) store.idempotency.set(`${toolName}:${idempotencyKey}`, result);
  return result;
}
