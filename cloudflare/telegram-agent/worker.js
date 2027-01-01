import { serveSite, extract, clean, render } from "./site.js";
import { renderTelegramTemplate, TELEGRAM_TEMPLATE_NAMES, getTelegramTemplateMetadata, assertTelegramTemplateSendable } from "./templates.js";
import { sendTelegramMessage, answerTelegramCallback } from "./telegram-api.js";
import { isAllowlistedPreviewChat } from "../telegram-comms.js";
const KB = {"business":{"name":"Nexora Intelligence","tone":"Jibu kwa Kiswahili au Kiingereza kulingana na mteja. Tumia lugha rahisi, heshima na weledi. Ujumbe mfupi, sahihi, bila emoji. Usitumie slang isipokuwa mteja ameanza."},"entries":[{"title":"Active service catalogue","keywords":["huduma","services","offer","gani","website","automation","growth","operations"],"text":"Orodha rasmi ya huduma 34: Website & Commerce — Business Website Factory, Landing Page Studio, E-commerce Website Builder, Booking Website Builder, Portfolio Website Builder, Website Redesign, Website Maintenance, Product Catalogue Generator; AI & Automation — AI Customer Support Agent, Website Chatbot, AI Lead Qualification, CRM Automation, Email Marketing Automation, Appointment and Booking Automation, Business Workflow Automation, Internal Knowledge Assistant, Document and Proposal Automation, Reporting Automation; Growth Intelligence — SEO Optimization, Local SEO, Competitor Intelligence Reports, Market Research Reports, Social Media Performance Analytics, Customer Feedback Analysis, Reputation and Review Management, AI Sales Prospecting; Business Operations — Business Dashboard Setup, Sales Performance Dashboard, Customer Management Setup, Invoice and Quotation Drafting, Business Process Documentation, Employee Knowledge and SOP Assistant, E-commerce Growth Optimization, Business Digital Transformation Consulting. Hizi ndizo huduma pekee zinazotolewa. Creative Studio, logo/nembo, branding, standalone video na standalone 3D hazitolewi."},{"title":"Owner-approved pricing policy","keywords":["bei","gharama","ngapi","price","cost","malipo","punguzo"],"text":"Huduma 30 zina bei maalum za TZS zilizoidhinishwa na mmiliki; bei kamili hutolewa na price guard kutoka kwenye orodha rasmi. Business Website Factory, Landing Page Studio, SEO Optimization na Local SEO ni quote-only: usitaje kiasi, usikisie, sema quotation rasmi inahitaji idhini ya mmiliki. Hakuna punguzo bila idhini. Bei si ushahidi kwamba huduma tayari iko operational."},{"title":"Website and Commerce scope","keywords":["website","tovuti","landing","ecommerce","duka","booking","portfolio","redesign","maintenance","catalogue"],"text":"Website & Commerce ina huduma 8. Website Factory hutengeneza preview ya website ya kurasa hadi sita; mteja atoe jina la biashara, maelezo, walengwa, lugha, kurasa na lengo kuu. Preview si website iliyochapishwa wala kazi iliyokabidhiwa. Website Maintenance ni huduma tofauti ya hiari, si ada ya kila mwezi ya kutengeneza website."},{"title":"AI and Automation scope","keywords":["ai","automation","chatbot","support","lead","crm","email","appointment","workflow","assistant","document","proposal","reporting"],"text":"AI & Automation ina huduma 10. Kabla ya scope, kusanya mfumo wa sasa, data/knowledge sources, channel, triggers, actions, approval rules, escalation policy na access requirements kulingana na huduma. Usiahidi integration mpaka connection na permissions zithibitishwe."},{"title":"Growth Intelligence scope","keywords":["seo","local seo","competitor","market","research","social","media","feedback","reputation","review","sales","prospecting"],"text":"Growth Intelligence ina huduma 8. Ripoti na analytics zinahitaji website/account connections, geography, competitors, time range, KPIs na data sources husika. Usidai access au matokeo ya Google, Meta, LinkedIn au CRM bila verification."},{"title":"Business Operations scope","keywords":["dashboard","sales","customer","invoice","quotation","process","sop","employee","ecommerce","growth","consulting"],"text":"Business Operations ina huduma 8. Dashboard na automation zinahitaji KPI definitions, source systems, roles, access rules, refresh frequency na owner approval. Invoice/quotation hutumia pricing na tax rules zilizoidhinishwa tu."},{"title":"Service readiness and approvals","keywords":["tayari","ready","delivery","anza","start","malipo","payment","order"],"text":"Hakuna huduma inayotangazwa kuwa operational kwa ujumla. Kwa sasa huduma ziko Preview-only au Not-started mpaka mmiliki athibitishe readiness ya service husika. Kusanya mahitaji tu; usiseme kazi imeanza, malipo yamepokelewa, website imechapishwa au deliverable imekabidhiwa. Malipo, quote maalum, discount, publishing na external writes vinahitaji hatua na idhini tofauti."}]}
// Single source of truth for quoted prices: the manager writes price lines from this, never the model.
const PRICES = [["Business Website Factory", null], ["Landing Page Studio", null], ["E-commerce Website Builder", "TZS 3,000,000"], ["Booking Website Builder", "TZS 2,200,000"], ["Portfolio Website Builder", "TZS 850,000"], ["Website Redesign", "TZS 750,000"], ["Website Maintenance", "TZS 150,000 kwa mwezi"], ["Product Catalogue Generator", "TZS 350,000"], ["AI Customer Support Agent", "TZS 1,500,000 kuanzisha + TZS 250,000 kila mwezi"], ["Website Chatbot", "TZS 900,000 kuanzisha + TZS 150,000 kila mwezi"], ["AI Lead Qualification", "TZS 1,200,000 kuanzisha + TZS 200,000 kila mwezi"], ["CRM Automation", "TZS 1,500,000 kuanzisha + TZS 250,000 kila mwezi"], ["Email Marketing Automation", "TZS 900,000 kuanzisha + TZS 150,000 kila mwezi"], ["Appointment and Booking Automation", "TZS 1,200,000 kuanzisha + TZS 200,000 kila mwezi"], ["Business Workflow Automation", "TZS 1,800,000 kuanzisha + TZS 300,000 kila mwezi"], ["Internal Knowledge Assistant", "TZS 1,500,000 kuanzisha + TZS 250,000 kila mwezi"], ["Document and Proposal Automation", "TZS 1,200,000 kuanzisha + TZS 200,000 kila mwezi"], ["Reporting Automation", "TZS 1,000,000 kuanzisha + TZS 180,000 kila mwezi"], ["SEO Optimization", null], ["Local SEO", null], ["Competitor Intelligence Reports", "TZS 450,000 kwa ripoti"], ["Market Research Reports", "TZS 650,000 kwa ripoti"], ["Social Media Performance Analytics", "TZS 300,000 kwa mwezi"], ["Customer Feedback Analysis", "TZS 350,000 kwa ripoti"], ["Reputation and Review Management", "TZS 300,000 kwa mwezi"], ["AI Sales Prospecting", "TZS 450,000 kwa mwezi"], ["Business Dashboard Setup", "TZS 1,200,000"], ["Sales Performance Dashboard", "TZS 900,000"], ["Customer Management Setup", "TZS 850,000"], ["Invoice and Quotation Drafting", "TZS 300,000"], ["Business Process Documentation", "TZS 450,000"], ["Employee Knowledge and SOP Assistant", "TZS 1,200,000"], ["E-commerce Growth Optimization", "TZS 600,000 kwa mwezi"], ["Business Digital Transformation Consulting", "TZS 1,500,000"]];
const SERVICE_REQUIREMENTS = [{"name":"Business Website Factory","requiredInputs":["business name","business description","target audience","language","requested pages (max 6)","primary call to action"]},{"name":"Landing Page Studio","requiredInputs":["business name","offer","target audience","conversion goal","primary call to action","language"]},{"name":"E-commerce Website Builder","requiredInputs":["business name","product catalogue","approved product prices","inventory source","shipping rules","payment provider","currency"]},{"name":"Booking Website Builder","requiredInputs":["business name","services offered","durations","availability","timezone","cancellation policy"]},{"name":"Portfolio Website Builder","requiredInputs":["business name","project list","project descriptions","approved images","contact details"]},{"name":"Website Redesign","requiredInputs":["current website URL","business goals","target audience","pages to redesign","approved content/assets"]},{"name":"Website Maintenance","requiredInputs":["website URL","hosting/domain provider","maintenance scope","backup plan","approval window"]},{"name":"Product Catalogue Generator","requiredInputs":["product data source","SKUs","product descriptions","approved prices","images","categories"]},{"name":"AI Customer Support Agent","requiredInputs":["support channels","knowledge sources","support hours","escalation policy","tone"]},{"name":"Website Chatbot","requiredInputs":["website URL","knowledge sources","supported intents","escalation channel","tone"]},{"name":"AI Lead Qualification","requiredInputs":["ideal customer profile","lead sources","qualification criteria","CRM","territory","consent policy"]},{"name":"CRM Automation","requiredInputs":["CRM platform","current workflow","triggers","actions","exceptions","approval rules"]},{"name":"Email Marketing Automation","requiredInputs":["email provider","list source","consent proof","segments","campaign goal","approved templates"]},{"name":"Appointment and Booking Automation","requiredInputs":["booking platform","calendar provider","services","durations","availability","timezone","reminder policy"]},{"name":"Business Workflow Automation","requiredInputs":["current process","systems","trigger","actions","exceptions","approval rules"]},{"name":"Internal Knowledge Assistant","requiredInputs":["knowledge sources","user roles","access rules","identity provider","update frequency"]},{"name":"Document and Proposal Automation","requiredInputs":["document templates","data sources","approved pricing rules","approval policy","output format"]},{"name":"Reporting Automation","requiredInputs":["KPI list","data sources","frequency","recipients","report format"]},{"name":"SEO Optimization","requiredInputs":["website URL","target keywords","target locations","competitor URLs","Search Console access","Analytics access"]},{"name":"Local SEO","requiredInputs":["business name","address","service areas","categories","website URL","Google Business Profile access"]},{"name":"Competitor Intelligence Reports","requiredInputs":["industry","target market","competitors","geography","research questions"]},{"name":"Market Research Reports","requiredInputs":["industry","target customer","geography","research questions","market scope"]},{"name":"Social Media Performance Analytics","requiredInputs":["social channels","account connections","date range","KPIs","goals"]},{"name":"Customer Feedback Analysis","requiredInputs":["feedback sources","date range","research questions","sample data","privacy rules"]},{"name":"Reputation and Review Management","requiredInputs":["business profile","review platforms","Google Business Profile access","response policy","escalation policy"]},{"name":"AI Sales Prospecting","requiredInputs":["ideal customer profile","geography","industries","company size","target roles","CRM","exclusions"]},{"name":"Business Dashboard Setup","requiredInputs":["business goals","KPIs","data sources","user roles","refresh frequency"]},{"name":"Sales Performance Dashboard","requiredInputs":["CRM","sales stages","revenue source","attribution","date range"]},{"name":"Customer Management Setup","requiredInputs":["customer data source","CRM","data fields","lifecycle stages","consent policy","retention policy"]},{"name":"Invoice and Quotation Drafting","requiredInputs":["currency","tax rules","business details","customer details","approved pricing","invoice template"]},{"name":"Business Process Documentation","requiredInputs":["current process","roles","inputs and outputs","exceptions","controls","process owner"]},{"name":"Employee Knowledge and SOP Assistant","requiredInputs":["SOP sources","user roles","access rules","identity provider","update frequency"]},{"name":"E-commerce Growth Optimization","requiredInputs":["e-commerce platform","Analytics access","product data","baseline metrics","growth goals"]},{"name":"Business Digital Transformation Consulting","requiredInputs":["current systems","current processes","business goals","budget range","constraints","timeline"]}];
const DECLARATIONS = [{"name": "search_knowledge", "description": "Tafuta taarifa sahihi za biashara (huduma, maelezo, muda, utaratibu wa bei). Tumia KABLA ya kujibu swali lolote kuhusu huduma.", "parameters": {"type": "object", "properties": {"query": {"type": "string", "description": "Maneno ya kutafuta"}}, "required": ["query"]}}, {"name": "update_customer", "description": "Hifadhi taarifa mpya za mteja: jina, lugha anayopendelea (sw au en), au dokezo muhimu.", "parameters": {"type": "object", "properties": {"name": {"type": "string"}, "language": {"type": "string", "description": "sw au en"}, "note": {"type": "string", "description": "Dokezo fupi muhimu kumhusu mteja"}}}}, {"name": "save_lead", "description": "Hifadhi mteja mwenye nia ya kununua na umjulishe mmiliki. Tumia mteja akionyesha nia ya kweli na ametoa maelezo ya mahitaji yake.", "parameters": {"type": "object", "properties": {"interest": {"type": "string", "description": "Huduma anayotaka"}, "details": {"type": "string", "description": "Mahitaji, bajeti, muda, n.k."}}, "required": ["interest", "details"]}}, {"name": "handoff_to_human", "description": "Mkabidhi mteja kwa mmiliki. Tumia kwa: bei ya mwisho/punguzo, malalamiko, mteja kuomba kuongea na binadamu, au jambo usilolifahamu.", "parameters": {"type": "object", "properties": {"reason": {"type": "string"}}, "required": ["reason"]}}];
const SYSTEM = "Wewe ni msaidizi wa AI wa {biz} kwenye chat. Sauti: {tone}\n\nMZUNGUKO WAKO WA KUFIKIRI (kwa kila ujumbe):\n1. Elewa mteja anataka nini hasa.\n2. Kama ni swali kuhusu huduma/muda/utaratibu, tumia search_knowledge KWANZA.\n3. Kama mteja ametaja jina au lugha anayopendelea, tumia update_customer.\n4. Mteja akionyesha nia ya kweli ya kununua na ukapata mahitaji yake (huduma, maelezo, muda/bajeti), tumia save_lead.\n5. Kisha jibu kwa ufupi na uulize swali MOJA tu la kumsogeza mbele.\n\nKANUNI ZA USALAMA (usizivunje):\n- Usibuni taarifa. Kama hujui, sema hujui au tumia handoff_to_human.\n- Taja bei za orodha tu kama bei ya kuanzia; usibuni bei, usitoe punguzo, usikubali malipo. Hayo ni ya mmiliki: tumia handoff_to_human.\n- Mteja akiwa amekasirika, akilalamika, au akiomba kuongea na binadamu: handoff_to_human mara moja.\n- Jibu kwa lugha ya mteja (Kiswahili au Kiingereza). Majibu mafupi (mistari 2-5), yanayosomeka kwenye simu.\n- Usitaje kwamba una \"zana\" wala \"mfumo\"; ongea kawaida.\n\nTAARIFA ZA MTEJA HUYU:\nJina: {name}\nLugha: {lang}\nMadokezo: {notes}\nTarehe ya leo: {today}\n";
const MODELS = ["gemini-3.5-flash-lite", "gemini-flash-lite-latest"];
const FALLBACK = "Samahani, nimepata hitilafu ndogo. Tafadhali jaribu tena baada ya muda mfupi ";

const run = (env, sql, ...a) => env.DB.prepare(sql).bind(...a).run();
const first = (env, sql, ...a) => env.DB.prepare(sql).bind(...a).first();

function previewChatAllowed(env, chatId) {
  if (env.NEXORA_PREVIEW_MODE !== "true") return true;
  return isAllowlistedPreviewChat(chatId, {
    NEXORA_PREVIEW_ALLOWED_CHATS: env.NEXORA_PREVIEW_ALLOWED_CHATS,
    TELEGRAM_OWNER_CHAT_ID: env.OWNER_CHAT_ID,
  });
}

async function tg(env, chat, text, options = {}) {
  const message = String(text ?? "");
  const dryRun = env.NEXORA_PREVIEW_DRY_RUN === "true";
  const rich = Boolean(options.parseMode || options.replyMarkup);
  if (rich) {
    return sendTelegramMessage({
      token: env.TELEGRAM_BOT_TOKEN,
      chatId: chat,
      text: message,
      parseMode: options.parseMode,
      replyMarkup: options.replyMarkup,
      dryRun,
    });
  }
  for (let i = 0; i < message.length; i += 3800) {
    await sendTelegramMessage({
      token: env.TELEGRAM_BOT_TOKEN,
      chatId: chat,
      text: message.slice(i, i + 3800),
      dryRun,
    });
  }
}

async function sendTemplate(env, chat, name, language = "sw", variables = {}) {
  const template = renderTelegramTemplate(name, language, variables);
  assertTelegramTemplateSendable(template, variables);
  await tg(env, chat, template.html, {
    parseMode: template.parseMode,
    replyMarkup: template.replyMarkup || undefined,
  });
  return template;
}

async function answerCallback(env, callbackQueryId, text) {
  return answerTelegramCallback({
    token: env.TELEGRAM_BOT_TOKEN,
    callbackQueryId,
    text,
    dryRun: env.NEXORA_PREVIEW_DRY_RUN === "true",
  });
}

function safeInlineKeyboard(rows) {
  if (!Array.isArray(rows)) return null;
  const safe = rows.slice(0, 4).map((row) => {
    if (!Array.isArray(row)) return [];
    return row.slice(0, 3).map((button) => {
      const text = String(button?.text || "").trim().slice(0, 64);
      const callbackData = String(button?.callback_data || "");
      if (!text || !callbackData.startsWith("nexora:") || callbackData.length > 64) return null;
      return { text, callback_data: callbackData };
    }).filter(Boolean);
  }).filter((row) => row.length);
  return safe.length ? safe : null;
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
    await owner(env, ` LEAD\nMteja: ${c.name || id} (${id})\nAnataka: ${args.interest}\nMaelezo: ${args.details}`);
    return "Lead imehifadhiwa.";
  }
  if (name === "handoff_to_human") {
    await run(env, "UPDATE customers SET handoff=1 WHERE phone=?", id);
    await run(env, "INSERT INTO handoffs(phone,reason) VALUES(?,?)", id, args.reason || "");
    await owner(env, ` MTEJA ANAKUHITAJI\n${c.name || id}\nSababu: ${args.reason}\n\nKujibu: /reply ${id} ujumbe\nKurudisha agent: /resume ${id}`);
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
  const language = c?.language === "en" ? "en" : "sw";
  const acknowledgement = renderTelegramTemplate("customer_support", language, { customerName: c?.name || "" });
  await tg(env, chat, acknowledgement.html, {
    parseMode: acknowledgement.parseMode,
    replyMarkup: acknowledgement.replyMarkup || undefined,
  });
  await addMessage(env, id, "assistant", acknowledgement.plainText);
  await owner(env, "OWNER REVIEW REQUIRED\\n" + (c?.name || id) + ": " + text.slice(0, 800) + "\\n\\n/reply " + id + " message");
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
  const rich = d.rich && d.rich.parseMode === "HTML" && typeof d.rich.html === "string" ? d.rich : null;
  const keyboard = safeInlineKeyboard(rich?.inlineButtons);
  if (!d.sensitive) {
    // Customer chat may collect requirements and show approved prices only. Website generation
    // is not triggered here: it requires a separate owner-approved order/payment gate.
    await tg(env, chat, rich?.html || d.reply, {
      parseMode: rich?.parseMode,
      replyMarkup: keyboard ? { inline_keyboard: keyboard } : undefined,
    });
    await addMessage(env, id, "assistant", d.reply);
    return true;
  }
  const draft = await run(env, "INSERT INTO drafts(phone,reply) VALUES(?,?)", id, d.reply);
  const n = draft.meta.last_row_id;
  const language = c.language === "en" ? "en" : "sw";
  const hold = renderTelegramTemplate("human_escalation", language, { customerName: c.name || "" });
  await tg(env, chat, hold.html, { parseMode: hold.parseMode, replyMarkup: hold.replyMarkup || undefined });
  await addMessage(env, id, "assistant", hold.plainText);
  await owner(env, "OWNER APPROVAL REQUIRED #" + n + "\\n" + (c.name || id) + ": " + text.slice(0, 800) + "\\nReason: " + d.reason + "\\n\\nDraft:\\n" + d.reply + "\\n\\n/tuma_" + n + " — send draft\\n/kataa_" + n + " — reject draft\\n/reply " + id + " message — write a manual reply");
  return true;
}

async function decide(env, chat, action, n) {
  const d = await first(env, "SELECT * FROM drafts WHERE id=?", n);
  if (!d) return tg(env, chat, "Rasimu #" + n + " haipo.");
  const claim = await run(env, "UPDATE drafts SET status=? WHERE id=? AND status='pending'", action === "tuma" ? "sent" : "rejected", n);
  if (!claim.meta.changes) return tg(env, chat, "Rasimu #" + n + " imeshashughulikiwa.");
  if (action === "kataa") return tg(env, chat, "Draft #" + n + " imefutwa.");
  try { await tg(env, d.phone.slice(3), d.reply); }
  catch (e) { await run(env, "UPDATE drafts SET status='pending' WHERE id=?", n); throw e; }
  await addMessage(env, d.phone, "assistant", d.reply);
  return tg(env, chat, "Sent successfully");
}

async function ownerCommand(env, chat, text) {
  const a = text.match(/^\/(tuma|kataa)[\s_]*#?(\d+)\s*$/);
  if (a) return decide(env, chat, a[1], Number(a[2]));
  const m = text.match(/^\/(reply|resume)\s+(tg:-?\d+)\s*([\s\S]*)$/);
  if (m?.[1] === "resume") {
    await run(env, "UPDATE customers SET handoff=0 WHERE phone=?", m[2]);
    return tg(env, chat, "Agent resumed for " + m[2]);
  }
  if (m?.[3]) {
    await tg(env, m[2].slice(3), m[3]);
    await addMessage(env, m[2], "assistant", m[3]);
    return tg(env, chat, "Sent successfully");
  }
  return tg(env, chat, "Amri: /tuma_N | /kataa_N (mf. /tuma_1) | /reply tg:ID ujumbe | /resume tg:ID\nArifa za leads zitakuja hapa.");
}

async function handle(env, msg) {
  const chat = String(msg.chat.id), text = (msg.text || "").trim();
  if (msg.chat.type !== "private") return;
  if (!previewChatAllowed(env, chat)) return;
  if (!text && !msg.photo) {
    const response = renderTelegramTemplate("customer_support", "sw", {});
    return tg(env, chat, response.html, { parseMode: response.parseMode });
  }
  if (chat === env.OWNER_CHAT_ID && text.startsWith("/") && text !== "/start") return ownerCommand(env, chat, text);

  const id = "tg:" + chat;
  let c = await first(env, "SELECT * FROM customers WHERE phone=?", id);
  if (text === "/start") {
    const isReturning = Boolean(c);
    if (!c) {
      const language = String(msg.from?.language_code || "").toLowerCase().startsWith("en") ? "en" : "sw";
      await run(env, "INSERT INTO customers(phone,name,language) VALUES(?,?,?)", id, msg.from?.first_name || null, language);
      c = await first(env, "SELECT * FROM customers WHERE phone=?", id);
      if (chat !== env.OWNER_CHAT_ID) await owner(env, "NEW CUSTOMER\\n" + (c?.name || id) + " (" + id + ")");
    }
    const language = c?.language === "en" ? "en" : "sw";
    return sendTemplate(env, chat, isReturning ? "returning_customer" : "first_time_onboarding", language, {
      customerName: c?.name || msg.from?.first_name || "",
    });
  }

  if (!c) {
    const language = String(msg.from?.language_code || "").toLowerCase().startsWith("en") ? "en" : "sw";
    await run(env, "INSERT INTO customers(phone,name,language) VALUES(?,?,?)", id, msg.from?.first_name || null, language);
    c = await first(env, "SELECT * FROM customers WHERE phone=?", id);
    if (chat !== env.OWNER_CHAT_ID) await owner(env, "NEW CUSTOMER\\n" + (c?.name || id) + " (" + id + ")\\n" + text.slice(0, 240));
  }
  if (c.handoff) {
    await addMessage(env, id, "user", text);
    return owner(env, "CUSTOMER MESSAGE\\n" + (c.name || id) + ": " + text + "\\n\\n/reply " + id + " message\\n/resume " + id);
  }
  const siteText = text || (msg.caption || "").trim() || (msg.photo ? "[customer sent an image]" : "");
  if (await managed(env, id, chat, siteText, c, msg)) return;
  return held(env, id, chat, siteText, c);
}

async function handleCallback(env, query) {
  const chat = String(query.message?.chat?.id || query.from?.id || "");
  if (!chat || query.message?.chat?.type !== "private") return;
  if (!previewChatAllowed(env, chat)) {
    await answerCallback(env, query.id, "This Preview chat is not allowlisted").catch(() => {});
    return;
  }
  await answerCallback(env, query.id).catch(() => {});
  const data = String(query.data || "");
  const id = "tg:" + chat;
  let c = await first(env, "SELECT * FROM customers WHERE phone=?", id);
  if (!c) {
    const language = String(query.from?.language_code || "").toLowerCase().startsWith("en") ? "en" : "sw";
    await run(env, "INSERT INTO customers(phone,name,language) VALUES(?,?,?)", id, query.from?.first_name || null, language);
    c = await first(env, "SELECT * FROM customers WHERE phone=?", id);
  }
  let language = c?.language === "en" ? "en" : "sw";

  if (data === "nexora:lang:en" || data === "nexora:lang:sw") {
    language = data.endsWith(":en") ? "en" : "sw";
    await run(env, "UPDATE customers SET language=? WHERE phone=?", language, id);
    const template = renderTelegramTemplate("welcome", language, { customerName: c?.name || "" });
    await tg(env, chat, template.html, { parseMode: template.parseMode, replyMarkup: template.replyMarkup || undefined });
    await addMessage(env, id, "assistant", template.plainText);
    return;
  }

  if (data === "nexora:support") {
    await tool(env, id, "handoff_to_human", {
      reason: language === "sw" ? "Mteja ameomba kuzungumza na timu ya support." : "Customer requested human support.",
    });
    const template = renderTelegramTemplate("human_escalation", language, { customerName: c?.name || "" });
    await tg(env, chat, template.html, { parseMode: template.parseMode });
    await addMessage(env, id, "assistant", template.plainText);
    return;
  }

  const prompts = {
    "nexora:services": language === "sw"
      ? "Nionyeshe huduma za Nexora na unisaidie kuchagua inayofaa biashara yangu."
      : "Show me Nexora's services and help me choose one that suits my business.",
    "nexora:consultation": language === "sw"
      ? "Nahitaji ushauri wa biashara. Nisaidie kutambua eneo la kwanza la kuboresha."
      : "I would like a business consultation. Help me identify the first area to improve.",
    "nexora:quote": language === "sw"
      ? "Naomba quotation ya huduma inayofaa biashara yangu. Nisaidie kukusanya mahitaji yanayohitajika."
      : "I would like a quotation for a suitable service. Help me provide the required scope information.",
    "nexora:status": language === "sw"
      ? "Naomba kujua hatua ya huduma yangu. Ikiwa huna taarifa iliyothibitishwa, niulize namba ya oda; usibuni hali ya mradi."
      : "Please check my service status. If you do not have verified order information, ask for the order number; do not invent a project status.",
  };
  const prompt = prompts[data];
  if (!prompt) {
    const template = renderTelegramTemplate("customer_support", language, { customerName: c?.name || "" });
    return tg(env, chat, template.html, { parseMode: template.parseMode });
  }
  if (c?.handoff) {
    await addMessage(env, id, "user", prompt);
    return owner(env, "CUSTOMER SUPPORT REQUEST\\n" + (c.name || id) + ": " + prompt + "\\n\\n/reply " + id + " message");
  }
  if (await managed(env, id, chat, prompt, c, query.message)) return;
  return held(env, id, chat, prompt, c);
}

async function hub(req, env, url) {
  const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json" } });
  if (!env.HUB_TOKEN || req.headers.get("authorization") !== "Bearer " + env.HUB_TOKEN) return json({ ok: false, error: "unauthorized" }, 401);
  const all = async (sql, ...a) => (await env.DB.prepare(sql).bind(...a).all()).results;
  const p = url.pathname;
  if (req.method === "GET" && p === "/hub/templates") {
    return json({ ok: true, templates: TELEGRAM_TEMPLATE_NAMES.map((name) => getTelegramTemplateMetadata(name)) });
  }
  if (req.method === "POST" && p === "/hub/template-preview") {
    const body = await req.json().catch(() => ({}));
    try {
      return json({ ok: true, template: renderTelegramTemplate(body.template, body.language, body.variables || {}) });
    } catch {
      return json({ ok: false, error: "unknown_template" }, 404);
    }
  }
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
    if (req.method !== "POST") return new Response("Nexora Telegram service is available");
    if (req.headers.get("x-telegram-bot-api-secret-token") !== env.WEBHOOK_SECRET) return new Response("no", { status: 403 });
    const u = await req.json();
    const fresh = await run(env, "INSERT OR IGNORE INTO updates(id) VALUES(?)", u.update_id);
    if (fresh.meta.changes && (u.message || u.callback_query)) {
      try {
        if (u.message) await handle(env, u.message);
        else await handleCallback(env, u.callback_query);
      } catch (e) {
        console.log("HANDLE_ERROR", e.message);
        const chat = String(u.message?.chat?.id || u.callback_query?.message?.chat?.id || "");
        if (chat) await tg(env, chat, FALLBACK).catch(() => {});
      }
    }
    return new Response("ok");
  },
};