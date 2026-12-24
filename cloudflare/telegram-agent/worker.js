import { siteFlow, serveSite, extract, clean, render } from "./site.js";
const KB = {"business": {"name": "Michael Caroly Leon - Huduma za Teknolojia na Biashara", "tone": "Ongea kama mtu wa kawaida kwenye simu: Kiswahili chepesi cha mtaani, mfupi, mchangamfu na mwenye heshima. Mteja akisema bro au mkuu, jibu hivyo hivyo. Usitumie maneno magumu ya kiofisi."}, "entries": [{"title": "Huduma tulizonazo", "keywords": ["huduma", "gani", "services", "logo", "nembo", "design", "graphic", "branding", "poster"], "text": "Makundi manne: Website, AI & Automation, Growth Intelligence, Business Operations. Hatuna huduma ya logo, branding wala graphic design (creative studio imeondolewa). Huduma zisizo kwenye orodha hii hazitolewi."}, {"title": "Website (bei TZS)", "keywords": ["website", "tovuti", "landing", "ecommerce", "duka", "booking", "portfolio", "redesign", "maintenance", "catalogue", "bei"], "text": "Business Website Factory: bei inathibitishwa na mmiliki kabla ya quote; Landing Page Studio: bei inathibitishwa na mmiliki kabla ya quote; E-commerce Website Builder 3,000,000; Booking Website Builder 2,200,000; Portfolio Website Builder 850,000; Website Redesign 750,000; Website Maintenance 150,000/mwezi (huduma TOFAUTI ya hiari, si sehemu ya bei ya kutengeneza website yoyote; kutengeneza website ni malipo ya mara moja kwa bei iliyotajwa); Product Catalogue Generator 350,000."}, {"title": "AI & Automation (TZS kuanzisha + kila mwezi)", "keywords": ["ai", "automation", "chatbot", "support", "lead", "crm", "email", "appointment", "workflow", "assistant", "document", "proposal", "reporting", "bei"], "text": "AI Customer Support Agent 1,500,000+250,000; Website Chatbot 900,000+150,000; AI Lead Qualification 1,200,000+200,000; CRM Automation 1,500,000+250,000; Email Marketing Automation 900,000+150,000; Appointment and Booking Automation 1,200,000+200,000; Business Workflow Automation 1,800,000+300,000; Internal Knowledge Assistant 1,500,000+250,000; Document and Proposal Automation 1,200,000+200,000; Reporting Automation 1,000,000+180,000."}, {"title": "Growth Intelligence (bei TZS)", "keywords": ["seo", "competitor", "market", "research", "social", "media", "feedback", "reputation", "review", "sales", "prospecting", "bei"], "text": "SEO Optimization, Local SEO: bei anathibitisha mmiliki. Competitor Intelligence Reports 450,000/report; Market Research Reports 650,000/report; Social Media Performance Analytics 300,000/mwezi; Customer Feedback Analysis 350,000/report; Reputation and Review Management 300,000/mwezi; AI Sales Prospecting 450,000/mwezi."}, {"title": "Business Operations (bei ya kuanzia TZS)", "keywords": ["dashboard", "sales", "customer", "invoice", "quotation", "process", "sop", "employee", "ecommerce", "growth", "consulting", "bei"], "text": "Business Dashboard Setup 1,200,000; Sales Performance Dashboard 900,000; Customer Management Setup 850,000; Invoice and Quotation Drafting 300,000; Business Process Documentation 450,000; Employee Knowledge and SOP Assistant 1,200,000; E-commerce Growth Optimization 600,000/mwezi; Business Digital Transformation Consulting 1,500,000."}, {"title": "Kanuni za bei", "keywords": ["bei", "gharama", "malipo", "punguzo", "discount", "lipa"], "text": "Bei za orodha ni za kuanzia. Punguzo, malipo na quote rasmi ni ya mmiliki."}]};
// Single source of truth for quoted prices: the manager writes price lines from this, never the model.
const PRICES = [["Business Website Factory", null], ["Landing Page Studio", null], ["E-commerce Website Builder", "TZS 3,000,000"], ["Booking Website Builder", "TZS 2,200,000"], ["Portfolio Website Builder", "TZS 850,000"], ["Website Redesign", "TZS 750,000"], ["Website Maintenance", "TZS 150,000 kwa mwezi"], ["Product Catalogue Generator", "TZS 350,000"], ["AI Customer Support Agent", "TZS 1,500,000 kuanzisha + TZS 250,000 kila mwezi"], ["Website Chatbot", "TZS 900,000 kuanzisha + TZS 150,000 kila mwezi"], ["AI Lead Qualification", "TZS 1,200,000 kuanzisha + TZS 200,000 kila mwezi"], ["CRM Automation", "TZS 1,500,000 kuanzisha + TZS 250,000 kila mwezi"], ["Email Marketing Automation", "TZS 900,000 kuanzisha + TZS 150,000 kila mwezi"], ["Appointment and Booking Automation", "TZS 1,200,000 kuanzisha + TZS 200,000 kila mwezi"], ["Business Workflow Automation", "TZS 1,800,000 kuanzisha + TZS 300,000 kila mwezi"], ["Internal Knowledge Assistant", "TZS 1,500,000 kuanzisha + TZS 250,000 kila mwezi"], ["Document and Proposal Automation", "TZS 1,200,000 kuanzisha + TZS 200,000 kila mwezi"], ["Reporting Automation", "TZS 1,000,000 kuanzisha + TZS 180,000 kila mwezi"], ["SEO Optimization", null], ["Local SEO", null], ["Competitor Intelligence Reports", "TZS 450,000 kwa ripoti"], ["Market Research Reports", "TZS 650,000 kwa ripoti"], ["Social Media Performance Analytics", "TZS 300,000 kwa mwezi"], ["Customer Feedback Analysis", "TZS 350,000 kwa ripoti"], ["Reputation and Review Management", "TZS 300,000 kwa mwezi"], ["AI Sales Prospecting", "TZS 450,000 kwa mwezi"], ["Business Dashboard Setup", "TZS 1,200,000"], ["Sales Performance Dashboard", "TZS 900,000"], ["Customer Management Setup", "TZS 850,000"], ["Invoice and Quotation Drafting", "TZS 300,000"], ["Business Process Documentation", "TZS 450,000"], ["Employee Knowledge and SOP Assistant", "TZS 1,200,000"], ["E-commerce Growth Optimization", "TZS 600,000 kwa mwezi"], ["Business Digital Transformation Consulting", "TZS 1,500,000"]];
const DECLARATIONS = [{"name": "search_knowledge", "description": "Tafuta taarifa sahihi za biashara (huduma, maelezo, muda, utaratibu wa bei). Tumia KABLA ya kujibu swali lolote kuhusu huduma.", "parameters": {"type": "object", "properties": {"query": {"type": "string", "description": "Maneno ya kutafuta"}}, "required": ["query"]}}, {"name": "update_customer", "description": "Hifadhi taarifa mpya za mteja: jina, lugha anayopendelea (sw au en), au dokezo muhimu.", "parameters": {"type": "object", "properties": {"name": {"type": "string"}, "language": {"type": "string", "description": "sw au en"}, "note": {"type": "string", "description": "Dokezo fupi muhimu kumhusu mteja"}}}}, {"name": "save_lead", "description": "Hifadhi mteja mwenye nia ya kununua na umjulishe mmiliki. Tumia mteja akionyesha nia ya kweli na ametoa maelezo ya mahitaji yake.", "parameters": {"type": "object", "properties": {"interest": {"type": "string", "description": "Huduma anayotaka"}, "details": {"type": "string", "description": "Mahitaji, bajeti, muda, n.k."}}, "required": ["interest", "details"]}}, {"name": "handoff_to_human", "description": "Mkabidhi mteja kwa mmiliki. Tumia kwa: bei ya mwisho/punguzo, malalamiko, mteja kuomba kuongea na binadamu, au jambo usilolifahamu.", "parameters": {"type": "object", "properties": {"reason": {"type": "string"}}, "required": ["reason"]}}];
const SYSTEM = "Wewe ni msaidizi wa AI wa {biz} kwenye chat. Sauti: {tone}\n\nMZUNGUKO WAKO WA KUFIKIRI (kwa kila ujumbe):\n1. Elewa mteja anataka nini hasa.\n2. Kama ni swali kuhusu huduma/muda/utaratibu, tumia search_knowledge KWANZA.\n3. Kama mteja ametaja jina au lugha anayopendelea, tumia update_customer.\n4. Mteja akionyesha nia ya kweli ya kununua na ukapata mahitaji yake (huduma, maelezo, muda/bajeti), tumia save_lead.\n5. Kisha jibu kwa ufupi na uulize swali MOJA tu la kumsogeza mbele.\n\nKANUNI ZA USALAMA (usizivunje):\n- Usibuni taarifa. Kama hujui, sema hujui au tumia handoff_to_human.\n- Taja bei za orodha tu kama bei ya kuanzia; usibuni bei, usitoe punguzo, usikubali malipo. Hayo ni ya mmiliki: tumia handoff_to_human.\n- Mteja akiwa amekasirika, akilalamika, au akiomba kuongea na binadamu: handoff_to_human mara moja.\n- Jibu kwa lugha ya mteja (Kiswahili au Kiingereza). Majibu mafupi (mistari 2-5), yanayosomeka kwenye simu.\n- Usitaje kwamba una \"zana\" wala \"mfumo\"; ongea kawaida.\n\nTAARIFA ZA MTEJA HUYU:\nJina: {name}\nLugha: {lang}\nMadokezo: {notes}\nTarehe ya leo: {today}\n";
const MODELS = ["gemini-3.5-flash-lite", "gemini-flash-lite-latest"];
const FALLBACK = "Samahani, nimepata hitilafu ndogo. Tafadhali jaribu tena baada ya muda mfupi 🙏";

const run = (env, sql, ...a) => env.DB.prepare(sql).bind(...a).run();
const first = (env, sql, ...a) => env.DB.prepare(sql).bind(...a).first();

async function tg(env, chat, text) {
  for (let i = 0; i < text.length; i += 3800) {
    const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text: text.slice(i, i + 3800) }),
    });
    if (!r.ok) throw new Error("telegram " + r.status);
  }
}
const owner = (env, text) => tg(env, env.OWNER_CHAT_ID, text).catch(e => console.log(e.message));
const addMessage = (env, id, role, content) => run(env, "INSERT INTO messages(phone,role,content) VALUES(?,?,?)", id, role, content);

const words = s => new Set(String(s).toLowerCase().match(/[\p{L}\p{N}_]+/gu) || []);
function search(query) {
  const q = words(query);
  const hits = KB.entries.map(e => {
    const hay = new Set([...words(e.title + " " + e.text), ...(e.keywords || [])]);
    return [[...q].filter(w => hay.has(w)).length, e];
  }).filter(x => x[0]).sort((a, b) => b[0] - a[0]).slice(0, 3).map(x => ({ title: x[1].title, text: x[1].text }));
  return hits.length ? hits : "Hakuna taarifa. Usibuni; kama ni muhimu, tumia handoff_to_human.";
}

async function tool(env, id, name, args) {
  if (name === "search_knowledge") return search(args.query || "");
  const c = await first(env, "SELECT * FROM customers WHERE phone=?", id);
  if (name === "update_customer") {
    const notes = args.note ? ((c.notes || "") + "\n- " + args.note).trim().slice(-1500) : c.notes;
    const lang = ["sw", "en"].includes(args.language) ? args.language : c.language;
    await run(env, "UPDATE customers SET name=?,language=?,notes=? WHERE phone=?", args.name || c.name, lang, notes, id);
    return "Imehifadhiwa.";
  }
  if (name === "save_lead") {
    await run(env, "INSERT INTO leads(phone,interest,details) VALUES(?,?,?)", id, args.interest || "", args.details || "");
    await owner(env, `🔥 LEAD\nMteja: ${c.name || id} (${id})\nAnataka: ${args.interest}\nMaelezo: ${args.details}`);
    return "Lead imehifadhiwa.";
  }
  if (name === "handoff_to_human") {
    await run(env, "UPDATE customers SET handoff=1 WHERE phone=?", id);
    await run(env, "INSERT INTO handoffs(phone,reason) VALUES(?,?)", id, args.reason || "");
    await owner(env, `🙋 MTEJA ANAKUHITAJI\n${c.name || id}\nSababu: ${args.reason}\n\nKujibu: /reply ${id} ujumbe\nKurudisha agent: /resume ${id}`);
    return "Mmiliki amejulishwa. Mwambie mteja atajibiwa na mmiliki.";
  }
  return "Zana isiyojulikana";
}

async function gemini(env, contents, system) {
  let last;
  for (const model of MODELS) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST", signal: AbortSignal.timeout(20000),
        headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
        body: JSON.stringify({ system_instruction: { parts: [{ text: system }] }, contents,
          tools: [{ function_declarations: DECLARATIONS }], generationConfig: { temperature: 0.4, maxOutputTokens: 2048 } }),
      });
      if (r.ok) return await r.json();
      last = new Error(model + " " + r.status);
    } catch (e) { last = e; }
    console.log("AI_ERROR", last.message);
  }
  throw last;
}

async function think(env, id, text, c) {
  const h = await env.DB.prepare("SELECT role,content FROM messages WHERE phone=? ORDER BY id DESC LIMIT 12").bind(id).all();
  await addMessage(env, id, "user", text);
  const system = SYSTEM.replace("{biz}", KB.business.name).replace("{tone}", KB.business.tone)
    .replace("{name}", c.name || "bado haijulikani").replace("{lang}", c.language || "sw")
    .replace("{notes}", c.notes || "hakuna").replace("{today}", new Date().toISOString().slice(0, 10));
  const contents = h.results.reverse().map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
  contents.push({ role: "user", parts: [{ text }] });
  let reply = "";
  try {
    for (let step = 0; step < 5; step++) {
      const data = await gemini(env, contents, system);
      const cand = data.candidates?.[0]?.content || {};
      cand.role ||= "model";
      const parts = cand.parts || [];
      const calls = parts.filter(p => p.functionCall).map(p => p.functionCall);
      if (!calls.length) { reply = parts.filter(p => !p.thought).map(p => p.text || "").join("").trim(); break; }
      contents.push(cand);
      const out = [];
      for (const f of calls) out.push({ functionResponse: { name: f.name, id: f.id, response: { result: await tool(env, id, f.name, f.args || {}) } } });
      contents.push({ role: "user", parts: out });
    }
  } catch (e) { console.log("AI_PATH_ERROR", e.message); }
  reply ||= FALLBACK;
  await addMessage(env, id, "assistant", reply);
  return reply;
}

// AI Browser Agent manages communication; returns false if unavailable so the local agent answers.
// Same guard as the manager: if the manager is down, sensitive messages still wait for the owner.
const SENSITIVE = /\b(bei|gharama|shilingi|tsh|tzs|punguzo|discount|price|cost|quote|malipo|lipa|nilipe|payment|refund|rudisha(ni)? pesa|lalamik\w*|nalalamika|malalamiko|complain\w*|mbaya|wezi|utapeli|binadamu|human|mmiliki|owner|mkataba|contract|naiomba|naihitaji|tuanze|anzeni|tunaanza|tutaanza|nimekubali|nakubali|tufanye|ndani ya (siku|wiki|muda|mwezi)|wiki|siku \d+|deadline|lini|kesho|tutakamilisha|tutamaliza|week|weeks|tomorrow)\b/i;
async function held(env, id, chat, text, c) {
  await addMessage(env, id, "user", text);
  const hold = "Poa, nimeipata 🙏 Nakurudia muda si mrefu.";
  await tg(env, chat, hold);
  await addMessage(env, id, "assistant", hold);
  await owner(env, `⚠️ AI Browser Agent haipatikani. Ujumbe unakusubiri:\n${c.name || id}: ${text.slice(0, 800)}\n\n/reply ${id} ujumbe`);
  return true;
}
async function managed(env, id, chat, text, c, msg) {
  if (!env.ABA || !env.HUB_TOKEN) return false;
  let d;
  try {
    const h = await env.DB.prepare("SELECT role,content FROM messages WHERE phone=? ORDER BY id DESC LIMIT 8").bind(id).all();
    const r = await env.ABA.fetch("https://aba/api/telegram/manage", {
      method: "POST", signal: AbortSignal.timeout(25000),
      headers: { "content-type": "application/json", authorization: "Bearer " + env.HUB_TOKEN },
      body: JSON.stringify({ customer: id, text, history: h.results.reverse(), profile: { name: c.name, language: c.language, notes: c.notes }, knowledge: KB, prices: PRICES }),
    });
    d = await r.json();
    if (!r.ok || !d.ok || !d.reply) throw new Error("manager " + r.status);
  } catch (e) { console.log("MANAGER_ERROR", e.message); return held(env, id, chat, text, c); }
  await addMessage(env, id, "user", text);
  if (d.lead && !(await first(env, "SELECT id FROM leads WHERE phone=? AND lower(interest)=lower(?) AND created_at > datetime('now','-1 day')", id, d.lead.interest))) await tool(env, id, "save_lead", d.lead);
  if (!d.sensitive) {
    // The Chief Communications Manager decides first; the website workflow is a delegated
    // capability and may only run after that decision. It never sends a parallel reply.
    try {
      const siteText = text || msg?.caption || (msg?.photo ? "[mteja ametuma picha]" : "");
      const built = await siteFlow(env, { id, chat, msg: msg || {}, text: siteText, name: c.name || id },
        { tg, owner, log: async () => {} }, { silent: true });
      if (built?.handled && built.reply) d.reply = built.reply;
    } catch (e) { console.log("SITE_DELEGATE_ERROR", e.message); }
    await tg(env, chat, d.reply);
    await addMessage(env, id, "assistant", d.reply);
    return true;
  }
  const draft = await run(env, "INSERT INTO drafts(phone,reply) VALUES(?,?)", id, d.reply);
  const n = draft.meta.last_row_id;
  const hold = "Poa, nimeipata 🙏 Nakurudia muda si mrefu.";
  await tg(env, chat, hold);
  await addMessage(env, id, "assistant", hold);
  await owner(env, `📝 JIBU LINASUBIRI IDHINI #${n}\n${c.name || id}: ${text.slice(0, 800)}\nSababu: ${d.reason}\n\nRasimu:\n${d.reply}\n\n/tuma_${n} — tuma rasimu\n/kataa_${n} — ifute\n/reply ${id} ujumbe — andika lako`);
  return true;
}

async function decide(env, chat, action, n) {
  const d = await first(env, "SELECT * FROM drafts WHERE id=?", n);
  if (!d) return tg(env, chat, "Rasimu #" + n + " haipo.");
  const claim = await run(env, "UPDATE drafts SET status=? WHERE id=? AND status='pending'", action === "tuma" ? "sent" : "rejected", n);
  if (!claim.meta.changes) return tg(env, chat, "Rasimu #" + n + " imeshashughulikiwa.");
  if (action === "kataa") return tg(env, chat, "🗑️ Rasimu #" + n + " imefutwa.");
  try { await tg(env, d.phone.slice(3), d.reply); }
  catch (e) { await run(env, "UPDATE drafts SET status='pending' WHERE id=?", n); throw e; }
  await addMessage(env, d.phone, "assistant", d.reply);
  return tg(env, chat, "✅ Imetumwa");
}

async function ownerCommand(env, chat, text) {
  const a = text.match(/^\/(tuma|kataa)[\s_]*#?(\d+)\s*$/);
  if (a) return decide(env, chat, a[1], Number(a[2]));
  const m = text.match(/^\/(reply|resume)\s+(tg:-?\d+)\s*([\s\S]*)$/);
  if (m?.[1] === "resume") {
    await run(env, "UPDATE customers SET handoff=0 WHERE phone=?", m[2]);
    return tg(env, chat, "✅ Agent imerudi kumhudumia " + m[2]);
  }
  if (m?.[3]) {
    await tg(env, m[2].slice(3), m[3]);
    await addMessage(env, m[2], "assistant", m[3]);
    return tg(env, chat, "✅ Imetumwa");
  }
  return tg(env, chat, "Amri: /tuma_N | /kataa_N (mf. /tuma_1) | /reply tg:ID ujumbe | /resume tg:ID\nArifa za leads zitakuja hapa.");
}

async function handle(env, msg) {
  const chat = String(msg.chat.id), text = (msg.text || "").trim();
  if (msg.chat.type !== "private") return;
  if (!text && !msg.photo) return tg(env, chat, "Kwa sasa nasoma maandishi na picha tu. Niandikie bro 🙏");
  if (chat === env.OWNER_CHAT_ID && text.startsWith("/") && text !== "/start") return ownerCommand(env, chat, text);
  if (text === "/start") return tg(env, chat, "Karibu! 👋 Mimi ni msaidizi wa AI. Niandikie unachohitaji.");
  const id = "tg:" + chat;
  let c = await first(env, "SELECT * FROM customers WHERE phone=?", id);
  if (!c) {
    await run(env, "INSERT INTO customers(phone,name) VALUES(?,?)", id, msg.from?.first_name || null);
    c = await first(env, "SELECT * FROM customers WHERE phone=?", id);
    if (chat !== env.OWNER_CHAT_ID) await owner(env, `🔥 MTEJA MPYA\n${c.name || id} (${id})\n${text.slice(0, 240)}`);
  }
  if (c.handoff) {
    await addMessage(env, id, "user", text);
    return owner(env, `💬 ${c.name || id}: ${text}\n\nKujibu: /reply ${id} ujumbe\nKurudisha agent: /resume ${id}`);
  }
  const siteText = text || (msg.caption || "").trim() || (msg.photo ? "[mteja ametuma picha]" : "");
  if (await managed(env, id, chat, siteText, c, msg)) return;
  // Never fall back to an ungoverned local model. If the manager is unavailable,
  // hold the message for the owner and acknowledge receipt without making promises.
  return held(env, id, chat, siteText, c);
}

async function hub(req, env, url) {
  const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json" } });
  if (!env.HUB_TOKEN || req.headers.get("authorization") !== "Bearer " + env.HUB_TOKEN) return json({ ok: false, error: "unauthorized" }, 401);
  const all = async (sql, ...a) => (await env.DB.prepare(sql).bind(...a).all()).results;
  const p = url.pathname;
  if (req.method === "GET" && p === "/hub/events") {
    const after = Number(url.searchParams.get("after")) || 0;
    return json({ ok: true, events: await all("SELECT id,phone AS customer,role,content,created_at FROM messages WHERE id>? ORDER BY id LIMIT 100", after) });
  }
  if (req.method === "GET" && p === "/hub/manager-check") {
    if (!env.ABA) return json({ ok: false, error: "no_binding" }, 503);
    const r = await env.ABA.fetch("https://aba/api/telegram/manage", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + env.HUB_TOKEN }, body: JSON.stringify({ text: "Mnatengeneza website?", knowledge: KB, prices: PRICES }) });
    return json({ ok: r.ok, status: r.status, manager: await r.json().catch(() => null) });
  }
  if (req.method === "POST" && p === "/hub/site-test") {
    const b = await req.json().catch(() => ({}));
    const x = await extract(env, String(b.text || ""), {});
    return json({ ok: !!x, data: x && clean(x), html: x ? render(clean(x)) : "" });
  }
  if (req.method === "GET" && p === "/hub/customers")
    return json({ ok: true, customers: await all("SELECT phone AS id,name,language,notes,handoff,created_at FROM customers ORDER BY created_at DESC LIMIT 100") });
  if (req.method === "GET" && p === "/hub/leads")
    return json({ ok: true, leads: await all("SELECT id,phone AS customer,interest,details,created_at FROM leads ORDER BY id DESC LIMIT 100") });
  if (req.method === "POST" && (p === "/hub/reply" || p === "/hub/handoff")) {
    const b = await req.json().catch(() => ({}));
    const c = await first(env, "SELECT phone FROM customers WHERE phone=?", String(b.customer || ""));
    if (!c) return json({ ok: false, error: "unknown_customer" }, 404);
    if (p === "/hub/handoff") {
      await run(env, "UPDATE customers SET handoff=? WHERE phone=?", b.handoff ? 1 : 0, c.phone);
      return json({ ok: true });
    }
    const text = String(b.text || "").trim();
    if (!text) return json({ ok: false, error: "empty_text" }, 400);
    await tg(env, c.phone.slice(3), text);
    await addMessage(env, c.phone, "assistant", text);
    return json({ ok: true });
  }
  return json({ ok: false, error: "not_found" }, 404);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/hub/")) return hub(req, env, url);
    if (url.pathname.startsWith("/s/") && req.method === "GET") return serveSite(env, url);
    if (req.method !== "POST") return new Response("agent iko hai ✅");
    if (req.headers.get("x-telegram-bot-api-secret-token") !== env.WEBHOOK_SECRET) return new Response("no", { status: 403 });
    const u = await req.json();
    const fresh = await run(env, "INSERT OR IGNORE INTO updates(id) VALUES(?)", u.update_id);
    if (fresh.meta.changes && u.message) {
      try { await handle(env, u.message); }
      catch (e) { console.log("HANDLE_ERROR", e.message); await tg(env, String(u.message.chat.id), FALLBACK).catch(() => {}); }
    }
    return new Response("ok");
  },
};