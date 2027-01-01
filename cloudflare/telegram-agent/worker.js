import { serveSite, extract, clean, render } from "./site.js";
const KB = {"business":{"name":"Nexora Intelligence","tone":"Jibu kwa Kiswahili au Kiingereza kulingana na mteja. Tumia lugha rahisi, heshima na weledi. Ujumbe mfupi, sahihi, bila emoji. Usitumie slang isipokuwa mteja ameanza."},"entries":[{"title":"Active service catalogue","keywords":["huduma","services","offer","gani","website","automation","growth","operations"],"text":"Orodha rasmi ya huduma 34: Website & Commerce — Business Website Factory, Landing Page Studio, E-commerce Website Builder, Booking Website Builder, Portfolio Website Builder, Website Redesign, Website Maintenance, Product Catalogue Generator; AI & Automation — AI Customer Support Agent, Website Chatbot, AI Lead Qualification, CRM Automation, Email Marketing Automation, Appointment and Booking Automation, Business Workflow Automation, Internal Knowledge Assistant, Document and Proposal Automation, Reporting Automation; Growth Intelligence — SEO Optimization, Local SEO, Competitor Intelligence Reports, Market Research Reports, Social Media Performance Analytics, Customer Feedback Analysis, Reputation and Review Management, AI Sales Prospecting; Business Operations — Business Dashboard Setup, Sales Performance Dashboard, Customer Management Setup, Invoice and Quotation Drafting, Business Process Documentation, Employee Knowledge and SOP Assistant, E-commerce Growth Optimization, Business Digital Transformation Consulting. Hizi ndizo huduma pekee zinazotolewa. Creative Studio, logo/nembo, branding, standalone video na standalone 3D hazitolewi."},{"title":"Owner-approved pricing policy","keywords":["bei","gharama","ngapi","price","cost","malipo","punguzo"],"text":"Huduma 30 zina bei maalum za TZS zilizoidhinishwa na mmiliki; bei kamili hutolewa na price guard kutoka kwenye orodha rasmi. Business Website Factory, Landing Page Studio, SEO Optimization na Local SEO ni quote-only: usitaje kiasi, usikisie, sema quotation rasmi inahitaji idhini ya mmiliki. Hakuna punguzo bila idhini. Bei si ushahidi kwamba huduma tayari iko operational."},{"title":"Website and Commerce scope","keywords":["website","tovuti","landing","ecommerce","duka","booking","portfolio","redesign","maintenance","catalogue"],"text":"Website & Commerce ina huduma 8. Website Factory kwa sasa hutoa private single-page responsive Preview yenye customer brief, business name, audience, language, CTA, brand colours, CSS 3D/motion na reduced-motion support. Mteja atoe jina la biashara, maelezo, walengwa, lugha moja, kurasa anazohitaji kwa ajili ya scope (si ahadi ya kuzalishwa zote), CTA, design direction, reference URLs, logo/brand assets zilizoidhinishwa na domain/hosting details. Preview ni ukurasa mmoja tu; multi-page AI generation, live forms, booking/commerce processing, domain/SSL, publishing na handover havijawezeshwa. Usiahidi matokeo hayo mpaka owner athibitishe readiness."},{"title":"AI and Automation scope","keywords":["ai","automation","chatbot","support","lead","crm","email","appointment","workflow","assistant","document","proposal","reporting"],"text":"AI & Automation ina huduma 10. Kabla ya scope, kusanya mfumo wa sasa, data/knowledge sources, channel, triggers, actions, approval rules, escalation policy na access requirements kulingana na huduma. Usiahidi integration mpaka connection na permissions zithibitishwe."},{"title":"Growth Intelligence scope","keywords":["seo","local seo","competitor","market","research","social","media","feedback","reputation","review","sales","prospecting"],"text":"Growth Intelligence ina huduma 8. Ripoti na analytics zinahitaji website/account connections, geography, competitors, time range, KPIs na data sources husika. Usidai access au matokeo ya Google, Meta, LinkedIn au CRM bila verification."},{"title":"Business Operations scope","keywords":["dashboard","sales","customer","invoice","quotation","process","sop","employee","ecommerce","growth","consulting"],"text":"Business Operations ina huduma 8. Dashboard na automation zinahitaji KPI definitions, source systems, roles, access rules, refresh frequency na owner approval. Invoice/quotation hutumia pricing na tax rules zilizoidhinishwa tu."},{"title":"Service readiness and approvals","keywords":["tayari","ready","delivery","anza","start","malipo","payment","order"],"text":"Hakuna huduma inayotangazwa kuwa operational kwa ujumla. Kwa sasa huduma ziko Preview-only au Not-started mpaka mmiliki athibitishe readiness ya service husika. Kusanya mahitaji tu; usiseme kazi imeanza, malipo yamepokelewa, website imechapishwa au deliverable imekabidhiwa. Malipo, quote maalum, discount, publishing na external writes vinahitaji hatua na idhini tofauti."}]}
// Single source of truth for quoted prices: the manager writes price lines from this, never the model.
const PRICES = [["Business Website Factory", null], ["Landing Page Studio", null], ["E-commerce Website Builder", "TZS 3,000,000"], ["Booking Website Builder", "TZS 2,200,000"], ["Portfolio Website Builder", "TZS 850,000"], ["Website Redesign", "TZS 750,000"], ["Website Maintenance", "TZS 150,000 kwa mwezi"], ["Product Catalogue Generator", "TZS 350,000"], ["AI Customer Support Agent", "TZS 1,500,000 kuanzisha + TZS 250,000 kila mwezi"], ["Website Chatbot", "TZS 900,000 kuanzisha + TZS 150,000 kila mwezi"], ["AI Lead Qualification", "TZS 1,200,000 kuanzisha + TZS 200,000 kila mwezi"], ["CRM Automation", "TZS 1,500,000 kuanzisha + TZS 250,000 kila mwezi"], ["Email Marketing Automation", "TZS 900,000 kuanzisha + TZS 150,000 kila mwezi"], ["Appointment and Booking Automation", "TZS 1,200,000 kuanzisha + TZS 200,000 kila mwezi"], ["Business Workflow Automation", "TZS 1,800,000 kuanzisha + TZS 300,000 kila mwezi"], ["Internal Knowledge Assistant", "TZS 1,500,000 kuanzisha + TZS 250,000 kila mwezi"], ["Document and Proposal Automation", "TZS 1,200,000 kuanzisha + TZS 200,000 kila mwezi"], ["Reporting Automation", "TZS 1,000,000 kuanzisha + TZS 180,000 kila mwezi"], ["SEO Optimization", null], ["Local SEO", null], ["Competitor Intelligence Reports", "TZS 450,000 kwa ripoti"], ["Market Research Reports", "TZS 650,000 kwa ripoti"], ["Social Media Performance Analytics", "TZS 300,000 kwa mwezi"], ["Customer Feedback Analysis", "TZS 350,000 kwa ripoti"], ["Reputation and Review Management", "TZS 300,000 kwa mwezi"], ["AI Sales Prospecting", "TZS 450,000 kwa mwezi"], ["Business Dashboard Setup", "TZS 1,200,000"], ["Sales Performance Dashboard", "TZS 900,000"], ["Customer Management Setup", "TZS 850,000"], ["Invoice and Quotation Drafting", "TZS 300,000"], ["Business Process Documentation", "TZS 450,000"], ["Employee Knowledge and SOP Assistant", "TZS 1,200,000"], ["E-commerce Growth Optimization", "TZS 600,000 kwa mwezi"], ["Business Digital Transformation Consulting", "TZS 1,500,000"]];
const SERVICE_REQUIREMENTS = [{"name":"Business Website Factory","requiredInputs":["business name","business description","target audience","single website language","requested pages for scope (current Preview renders one page)","primary call to action","design direction","reference website URLs","brand palette and authorized logo/images","domain and hosting details"]},{"name":"Landing Page Studio","requiredInputs":["business name","offer and verified proof points","target audience","conversion goal","primary call to action","single website language","design direction","reference website URLs","brand palette and authorized assets","form destination specification"]},{"name":"E-commerce Website Builder","requiredInputs":["business name","product catalogue","approved product prices","inventory source","shipping rules","payment provider","currency","design direction","reference website URLs","domain and hosting details"]},{"name":"Booking Website Builder","requiredInputs":["business name","services offered","durations","availability","timezone","cancellation policy","booking platform","payment provider","design direction","domain and hosting details"]},{"name":"Portfolio Website Builder","requiredInputs":["business name","project list","project descriptions","approved images","contact details","design direction","reference website URLs","brand palette"]},{"name":"Website Redesign","requiredInputs":["current website URL","business goals","target audience","pages to redesign","approved content/assets","brand palette","design direction","reference website URLs","domain and hosting details"]},{"name":"Website Maintenance","requiredInputs":["website URL","hosting/domain provider","maintenance scope","backup plan","approval window","authorized contact","access method (never send passwords in chat)"]},{"name":"Product Catalogue Generator","requiredInputs":["product data source","SKUs","product descriptions","approved prices","images","categories","currency","inventory source"]},{"name":"AI Customer Support Agent","requiredInputs":["support channels","knowledge sources","support hours","escalation policy","tone"]},{"name":"Website Chatbot","requiredInputs":["website URL","knowledge sources","supported intents","escalation channel","tone"]},{"name":"AI Lead Qualification","requiredInputs":["ideal customer profile","lead sources","qualification criteria","CRM","territory","consent policy"]},{"name":"CRM Automation","requiredInputs":["CRM platform","current workflow","triggers","actions","exceptions","approval rules"]},{"name":"Email Marketing Automation","requiredInputs":["email provider","list source","consent proof","segments","campaign goal","approved templates"]},{"name":"Appointment and Booking Automation","requiredInputs":["booking platform","calendar provider","services","durations","availability","timezone","reminder policy"]},{"name":"Business Workflow Automation","requiredInputs":["current process","systems","trigger","actions","exceptions","approval rules"]},{"name":"Internal Knowledge Assistant","requiredInputs":["knowledge sources","user roles","access rules","identity provider","update frequency"]},{"name":"Document and Proposal Automation","requiredInputs":["document templates","data sources","approved pricing rules","approval policy","output format"]},{"name":"Reporting Automation","requiredInputs":["KPI list","data sources","frequency","recipients","report format"]},{"name":"SEO Optimization","requiredInputs":["website URL","target keywords","target locations","competitor URLs","Search Console access","Analytics access"]},{"name":"Local SEO","requiredInputs":["business name","address","service areas","categories","website URL","Google Business Profile access"]},{"name":"Competitor Intelligence Reports","requiredInputs":["industry","target market","competitors","geography","research questions"]},{"name":"Market Research Reports","requiredInputs":["industry","target customer","geography","research questions","market scope"]},{"name":"Social Media Performance Analytics","requiredInputs":["social channels","account connections","date range","KPIs","goals"]},{"name":"Customer Feedback Analysis","requiredInputs":["feedback sources","date range","research questions","sample data","privacy rules"]},{"name":"Reputation and Review Management","requiredInputs":["business profile","review platforms","Google Business Profile access","response policy","escalation policy"]},{"name":"AI Sales Prospecting","requiredInputs":["ideal customer profile","geography","industries","company size","target roles","CRM","exclusions"]},{"name":"Business Dashboard Setup","requiredInputs":["business goals","KPIs","data sources","user roles","refresh frequency"]},{"name":"Sales Performance Dashboard","requiredInputs":["CRM","sales stages","revenue source","attribution","date range"]},{"name":"Customer Management Setup","requiredInputs":["customer data source","CRM","data fields","lifecycle stages","consent policy","retention policy"]},{"name":"Invoice and Quotation Drafting","requiredInputs":["currency","tax rules","business details","customer details","approved pricing","invoice template"]},{"name":"Business Process Documentation","requiredInputs":["current process","roles","inputs and outputs","exceptions","controls","process owner"]},{"name":"Employee Knowledge and SOP Assistant","requiredInputs":["SOP sources","user roles","access rules","identity provider","update frequency"]},{"name":"E-commerce Growth Optimization","requiredInputs":["e-commerce platform","Analytics access","product data","baseline metrics","growth goals"]},{"name":"Business Digital Transformation Consulting","requiredInputs":["current systems","current processes","business goals","budget range","constraints","timeline"]}];
const DECLARATIONS = [{"name": "search_knowledge", "description": "Tafuta taarifa sahihi za biashara (huduma, maelezo, muda, utaratibu wa bei). Tumia KABLA ya kujibu swali lolote kuhusu huduma.", "parameters": {"type": "object", "properties": {"query": {"type": "string", "description": "Maneno ya kutafuta"}}, "required": ["query"]}}, {"name": "update_customer", "description": "Hifadhi taarifa mpya za mteja: jina, lugha anayopendelea (sw au en), au dokezo muhimu.", "parameters": {"type": "object", "properties": {"name": {"type": "string"}, "language": {"type": "string", "description": "sw au en"}, "note": {"type": "string", "description": "Dokezo fupi muhimu kumhusu mteja"}}}}, {"name": "save_lead", "description": "Hifadhi mteja mwenye nia ya kununua na umjulishe mmiliki. Tumia mteja akionyesha nia ya kweli na ametoa maelezo ya mahitaji yake.", "parameters": {"type": "object", "properties": {"interest": {"type": "string", "description": "Huduma anayotaka"}, "details": {"type": "string", "description": "Mahitaji, bajeti, muda, n.k."}}, "required": ["interest", "details"]}}, {"name": "handoff_to_human", "description": "Mkabidhi mteja kwa mmiliki. Tumia kwa: bei ya mwisho/punguzo, malalamiko, mteja kuomba kuongea na binadamu, au jambo usilolifahamu.", "parameters": {"type": "object", "properties": {"reason": {"type": "string"}}, "required": ["reason"]}}];
const SYSTEM = "Wewe ni msaidizi wa AI wa {biz} kwenye chat. Sauti: {tone}\n\nMZUNGUKO WAKO WA KUFIKIRI (kwa kila ujumbe):\n1. Elewa mteja anataka nini hasa.\n2. Kama ni swali kuhusu huduma/muda/utaratibu, tumia search_knowledge KWANZA.\n3. Kama mteja ametaja jina au lugha anayopendelea, tumia update_customer.\n4. Mteja akionyesha nia ya kweli ya kununua na ukapata mahitaji yake (huduma, maelezo, muda/bajeti), tumia save_lead.\n5. Kisha jibu kwa ufupi na uulize swali MOJA tu la kumsogeza mbele.\n\nKANUNI ZA USALAMA (usizivunje):\n- Usibuni taarifa. Kama hujui, sema hujui au tumia handoff_to_human.\n- Taja bei za orodha tu kama bei ya kuanzia; usibuni bei, usitoe punguzo, usikubali malipo. Hayo ni ya mmiliki: tumia handoff_to_human.\n- Mteja akiwa amekasirika, akilalamika, au akiomba kuongea na binadamu: handoff_to_human mara moja.\n- Jibu kwa lugha ya mteja (Kiswahili au Kiingereza). Majibu mafupi (mistari 2-5), yanayosomeka kwenye simu.\n- Usitaje kwamba una \"zana\" wala \"mfumo\"; ongea kawaida.\n\nTAARIFA ZA MTEJA HUYU:\nJina: {name}\nLugha: {lang}\nMadokezo: {notes}\nTarehe ya leo: {today}\n";
const MODELS = ["gemini-3.5-flash-lite", "gemini-flash-lite-latest"];
const FALLBACK = "Samahani, nimepata hitilafu ndogo. Tafadhali jaribu tena baada ya muda mfupi 🙏";

const run = (env, sql, ...a) => env.DB.prepare(sql).bind(...a).run();
const first = (env, sql, ...a) => env.DB.prepare(sql).bind(...a).first();

function previewChatAllowed(env, chatId) {
  if (env.NEXORA_PREVIEW_MODE === "false") return true;
  const allowed = String(env.NEXORA_PREVIEW_ALLOWED_CHATS || "").split(",").map((x) => x.trim()).filter(Boolean);
  return Boolean(chatId && (String(chatId) === String(env.OWNER_CHAT_ID || "") || allowed.includes(String(chatId))));
}
function outboundEnabled(env) {
  return env.NEXORA_PREVIEW_MODE === "false" && env.NEXORA_PREVIEW_DRY_RUN === "false" && env.NEXORA_OUTBOUND_ENABLED === "true";
}
async function tg(env, chat, text) {
  if (!outboundEnabled(env)) return { ok: true, dryRun: true, outboundStatus: "NOT_SENT" };
  for (let i = 0; i < text.length; i += 3800) {
    const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text: text.slice(i, i + 3800) }),
    });
    if (!r.ok) throw new Error("telegram " + r.status);
  }
  return { ok: true, dryRun: false, outboundStatus: "SENT" };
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
      body: JSON.stringify({ customer: id, text, history: h.results.reverse(), profile: { name: c.name, language: c.language, notes: c.notes }, knowledge: KB, prices: PRICES, serviceRequirements: SERVICE_REQUIREMENTS }),
    });
    d = await r.json();
    if (!r.ok || !d.ok || !d.reply) throw new Error("manager " + r.status);
  } catch (e) { console.log("MANAGER_ERROR", e.message); return held(env, id, chat, text, c); }
  await addMessage(env, id, "user", text);
  if (d.lead && !(await first(env, "SELECT id FROM leads WHERE phone=? AND lower(interest)=lower(?) AND created_at > datetime('now','-1 day')", id, d.lead.interest))) await tool(env, id, "save_lead", d.lead);
  if (!d.sensitive) {
    // Customer chat may collect requirements and show approved prices only. Website generation
    // is not triggered here: it requires a separate owner-approved order/payment gate.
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
  if (action === "tuma" && !outboundEnabled(env)) return tg(env, chat, "Preview mode: rasimu #" + n + " imehifadhiwa lakini haijatumwa. Tuma nje kutawezeshwa tu baada ya Preview kuzimwa na outbound gates zote kuidhinishwa.");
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
    if (!outboundEnabled(env)) return tg(env, chat, "Preview mode: jibu limezuiwa na halijatumwa.");
    await tg(env, m[2].slice(3), m[3]);
    await addMessage(env, m[2], "assistant", m[3]);
    return tg(env, chat, "✅ Imetumwa");
  }
  return tg(env, chat, "Amri: /tuma_N | /kataa_N (mf. /tuma_1) | /reply tg:ID ujumbe | /resume tg:ID\nArifa za leads zitakuja hapa.");
}

async function handle(env, msg) {
  const chat = String(msg.chat.id), text = (msg.text || "").trim();
  if (msg.chat.type !== "private") return;
  if (!previewChatAllowed(env, chat)) return;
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
    const r = await env.ABA.fetch("https://aba/api/telegram/manage", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + env.HUB_TOKEN }, body: JSON.stringify({ text: "Mnatengeneza website?", knowledge: KB, prices: PRICES, serviceRequirements: SERVICE_REQUIREMENTS }) });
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