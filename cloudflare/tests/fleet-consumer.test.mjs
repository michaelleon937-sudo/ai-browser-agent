import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source = readFileSync(new URL("../fleet-consumer/worker.js", import.meta.url), "utf8");
test("the 90-agent registry is unique",()=>{const m=source.match(/const AGENT_IDS = "([^"]+)"/);assert.ok(m);const ids=m[1].split(/\s+/);assert.equal(ids.length,90);assert.equal(new Set(ids).size,90);});
test("83 unique agents have Cron schedules",()=>{const start=source.indexOf("const CONTINUOUS = [");const end=source.indexOf("].map",start);const block=source.slice(start,end);const a=[...block.matchAll(/\["([^"]+)","([^"]+)"\]/g)];assert.equal(a.length,83);assert.equal(new Set(a.map(x=>x[1])).size,83);});
test("global search includes six no-key public providers",()=>{for(const n of ["GDELT Global News API","DuckDuckGo HTML Search","Bing News RSS","Google News RSS","Hacker News Algolia","GitHub Issues Search"])assert.ok(source.includes(n));});
test("opportunities require service fit and explicit buyer intent",()=>assert.ok(source.includes("if(!serviceFit.length||!intentSignals.length)return 0;")));
test("weak hiring, agency and vendor words cannot qualify by themselves",()=>{const m=source.match(/const intentTerms=\[([^\]]+)\]/);assert.ok(m);for(const weak of ["agency","vendor","supplier","contract","partnership","hiring","looking for","seeking"])assert.ok(!m[1].includes("\""+weak+"\""));});
test("recruitment and sponsorship posts are disqualified",()=>{assert.ok(source.includes("const disqualifiers=["));for(const term of ["job opportunity","internship","salary","recruitment","sponsor deal","sponsorship"])assert.ok(source.includes('"'+term+'"'));});
test("TED parser does not inject synthetic service-fit keywords",()=>{assert.ok(source.includes("Active public procurement notice; buyer "));assert.ok(!source.includes("const serviceSummary=\"IT services software development internet services website development digital marketing"));});
test("World Bank parser does not inject synthetic service-fit keywords",()=>{assert.ok(source.includes("Public procurement notice; buyer "));assert.ok(!source.includes("const serviceSummary=\"IT services ICT services information technology software development"));});
test("irrelevant provider results trigger fallback",()=>{assert.ok(source.includes("const qualified=parsed.filter(item=>relevance(item)>=4);"));assert.ok(source.includes("_no_qualified_buyer_intent"));});
test("monitor-clients now has a buyer-intent query",()=>{const q=source.slice(source.indexOf("const QUERIES ="),source.indexOf("const REGIONS"));assert.ok(q.includes("monitor-clients"));assert.ok(q.includes("looking for an agency"));});
test("funding monitor does not consume procurement-only APIs",()=>{assert.ok(source.includes("const useWorldBank=[\"monitor-opportunities\",\"monitor-news\",\"mon-tech-news\",\"mon-tenders-tz\""));assert.ok(source.includes("const useTed=[\"monitor-opportunities\",\"monitor-news\",\"mon-tech-news\"]"));});
test("market research and reputation services have explicit fit labels",()=>{assert.equal(source.split("Market and competitor intelligence").length-1,2);});
test("procurement notices must have a future deadline or be published within 90 days",()=>{assert.ok(source.includes("function isFreshProcurement(item)"));assert.ok(source.includes("deadlines.some(value=>value>=now)"));assert.ok(source.includes("published.some(value=>value>=now-90*86400000"));assert.ok(source.includes("parsed=procurement?parsed.filter(isFreshProcurement):parsed.filter(isRecentPublicEvidence)"));});
test("TED CPV scope excludes broad IT infrastructure and creative design",()=>{assert.ok(source.includes("classification-cpv IN (72413000 79310000 79340000 79341000 79342000 79413000)"));assert.ok(!source.includes("classification-cpv IN (72000000 72200000 72400000"));});
test("generic software-development procurement is not a Nexora service-fit signal",()=>{assert.ok(!source.includes('terms:["software development","digital transformation"'));assert.ok(source.includes("survey analysis"));assert.ok(source.includes("economic research"));});
test("successful providers with no qualified leads complete without retrying",()=>{assert.ok(source.includes("hadSuccessfulResponse=true;"));assert.ok(source.includes('outcome:"no_qualified_results"'));assert.ok(source.includes("if(hadSuccessfulResponse){"));});
test("all-provider outages still throw into Queue retry/backoff",()=>assert.ok(source.includes('throw new Error("all_search_providers_failed:"')));
test("all nine miracle layers remain defined",()=>{const m=source.match(/const layers=\[([\s\S]*?)\n  \];/);assert.ok(m);assert.equal([...m[1].matchAll(/agentId:"([^"]+)"/g)].length,9);});
test("outreach remains approval-only and unsent",()=>{for(const v of ['status:"PENDING_HUMAN_APPROVAL"','outboundStatus:"NOT_SENT"','recipient:null','approvalRequired:true'])assert.ok(source.includes(v));});

test("82 public-discovery agents have role-specific query maps",()=>{const start=source.indexOf("const QUERIES = {");const end=source.indexOf("\n};",start);const block=source.slice(start,end);const ids=[...block.matchAll(/^  "([^"]+)":/gm)].map(x=>x[1]);assert.equal(ids.length,82);const c=source.indexOf("const CONTINUOUS = [");const ce=source.indexOf("].map",c);const scheduled=[...source.slice(c,ce).matchAll(/\["([^"]+)","([^"]+)"\]/g)].map(x=>x[1]);assert.ok(ids.every(id=>scheduled.includes(id)));});
test("retired Creative Studio agents are not reactivated for prospecting",()=>{const start=source.indexOf("const QUERIES = {");const end=source.indexOf("\n};",start);const block=source.slice(start,end);for(const id of ["cre-logo","cre-3d","cre-video-script","cre-brand-kit"])assert.ok(!block.includes(id));});
test("QA and repair agents remain internal and are not public discovery",()=>{const start=source.indexOf("const QUERIES = {");const end=source.indexOf("\n};",start);const block=source.slice(start,end);for(const id of ["qa-content","qa-visual","repair-auto"])assert.ok(!block.includes(id));});

test("Hacker News and GitHub fallback adapters use simple phrase anchors and recent dates",()=>{assert.ok(source.includes('candidate.kind==="hn"'));assert.ok(source.includes('candidate.kind==="github"'));assert.ok(source.includes("created_at_i%3E"));assert.ok(source.includes("is:issue is:open created:>="));assert.ok(source.includes("providerQuery=q.replace"));});

test("provider candidate evidence is retained for rejected and accepted results",()=>{assert.ok(source.includes("providerAudit.push"));assert.ok(source.includes("candidateAudit:providerAudit.slice(0,40)"));assert.ok(source.includes("const candidateAudit=providerAudit.slice(0,40);"));assert.ok(source.includes("publishedAt:item.publishedAt||null"));});

test("specific AI consulting partner buyer intent is recognized",()=>{assert.ok(source.includes("seeking an AI consulting partner"));const q=source.slice(source.indexOf("const QUERIES = {"),source.indexOf("\n};",source.indexOf("const QUERIES = {")));assert.ok(q.includes("mon-twitter-x"));assert.ok(q.includes("mon-ai-tools"));});

test("all public search results must be dated within 90 days",()=>{assert.ok(source.includes("function isRecentPublicEvidence(item)"));assert.ok(source.includes("published.some(value=>value>=now-90*86400000"));assert.ok(source.includes("parsed=procurement?parsed.filter(isFreshProcurement):parsed.filter(isRecentPublicEvidence)"));});
test("stale candidate evidence is retained with explicit freshness status",()=>{assert.ok(source.includes("freshnessStatus:procurement?"));assert.ok(source.includes("STALE_OR_EXPIRED"));assert.ok(source.includes("STALE_OR_UNDATED"));assert.ok(source.includes("_stale_or_undated"));});

test("Hacker News and GitHub providers use service anchors",()=>{assert.ok(source.includes("const providerGroups="));assert.ok(source.includes("const serviceAnchors="));assert.ok(source.includes("const hnCandidates=serviceAnchors.slice(0,3)"));assert.ok(source.includes("const githubQuery="));});

test("the 90-agent catalogue contains no video, graphics or branding production roles",()=>{const core=readFileSync(new URL("../../agents/catalogue.js",import.meta.url),"utf8");const extra=readFileSync(new URL("../../agents/definitions-extra.js",import.meta.url),"utf8");const ids=[...((core+extra).matchAll(/\bid:\s*'([^']+)'/g))].map(x=>x[1]);assert.equal(ids.length,90);assert.equal(new Set(ids).size,90);for(const id of ["creative-core","pres-pitch","pres-social","cre-logo","cre-brand-kit","cre-social-pack","cre-presentation","cre-video-script","cre-3d","cre-print","cre-ui-mock","cre-motion","cre-packaging"])assert.ok(!ids.includes(id));assert.ok(!/capabilities:\s*\[[^\]]*'creative'/.test(core+extra));});
test("CRM and financial service demand monitors are included in public discovery",()=>{const start=source.indexOf("const QUERIES = {");const end=source.indexOf("\n};",start);const block=source.slice(start,end);for(const id of ["financial-core","crm-churn","crm-upsell","crm-onboarding","crm-nps","ops-sop","ops-dashboard","ops-crm-automation","ops-knowledge","ops-quotations","ops-booking-automation","ops-workflow-automation","growth-local-seo","growth-reputation","growth-ecommerce","growth-market-research","growth-competitor-intel","growth-social-analytics"])assert.ok(block.includes('"'+id+'"'));});


import { fetchProviderWithRetry, isRetryableProviderStatus, parseEvidenceDates, isFreshProcurement, isRecentPublicEvidence, serviceFitLabels, relevance } from "../fleet-consumer/worker.js";
test("transient provider HTTP statuses are retried but permanent errors are not",()=>{
  for(const status of [408,425,429,500,502,503,504])assert.equal(isRetryableProviderStatus(status),true);
  for(const status of [200,400,401,403,404])assert.equal(isRetryableProviderStatus(status),false);
});
test("provider fetch retries 429 and 503 with bounded backoff before succeeding",async()=>{
  const statuses=[429,503,200],waits=[];let calls=0;
  const response=await fetchProviderWithRetry({url:"https://provider.invalid/search",kind:"json",timeout:1000},async()=>{
    const status=statuses[calls++];return {ok:status===200,status,headers:{get:()=>null},clone:()=>({json:async()=>({})})};
  },async ms=>waits.push(ms));
  assert.equal(response.status,200);assert.equal(calls,3);assert.deepEqual(waits,[350,1000]);
});
test("provider fetch honours a bounded Retry-After header",async()=>{
  const waits=[];let calls=0;
  const response=await fetchProviderWithRetry({url:"https://provider.invalid/search",kind:"json",timeout:1000},async()=>{
    calls++;return calls===1?{ok:false,status:429,headers:{get:()=>"8"}}:{ok:true,status:200,headers:{get:()=>null},clone:()=>({json:async()=>({})})};
  },async ms=>waits.push(ms));
  assert.equal(response.status,200);assert.equal(calls,2);assert.deepEqual(waits,[2500]);
});

test("provider fetch retries malformed JSON responses from HTTP-200 endpoints",async()=>{
  const waits=[];let calls=0;
  const response=await fetchProviderWithRetry({url:"https://provider.invalid/search",kind:"json",timeout:1000},async()=>{
    calls++;
    return calls===1?{ok:true,status:200,headers:{get:()=>null},clone:()=>({json:async()=>{throw new Error("rate limit text")}})}:{ok:true,status:200,headers:{get:()=>null},clone:()=>({json:async()=>({articles:[]})})};
  },async ms=>waits.push(ms));
  assert.equal(response.status,200);assert.equal(calls,2);assert.deepEqual(waits,[350]);
});
test("TED procurement query is constrained to the rolling 90-day publication window",()=>{
  const source=readFileSync(new URL("../fleet-consumer/worker.js",import.meta.url),"utf8");
  assert.match(source,/publication-date>="\+tedSince/);
});
test("World Bank procurement source is not narrowed to a single generic free-text term",()=>{
  const source=readFileSync(new URL("../fleet-consumer/worker.js",import.meta.url),"utf8");
  assert.match(source,/new URLSearchParams\(\{format:"json",rows:"50",os:"0",srt:"noticedate desc,id asc"\}\)/);
});

test("TED procurement query sorts the most recent publication dates first",()=>{
  const source=readFileSync(new URL("../fleet-consumer/worker.js",import.meta.url),"utf8");
  assert.match(source,/SORT BY publication-date DESC/);
});
test("Bing uses its News RSS endpoint and general web providers omit unsupported after syntax",()=>{
  const source=readFileSync(new URL("../fleet-consumer/worker.js",import.meta.url),"utf8");
  assert.match(source,/www\.bing\.com\/news\/search\?format=rss/);
  assert.match(source,/encodeURIComponent\(providerQuery\)/);
});
test("Hacker News and GitHub fallback searches use service anchors, not an overly narrow buyer-intent phrase pair",()=>{
  const source=readFileSync(new URL("../fleet-consumer/worker.js",import.meta.url),"utf8");
  assert.match(source,/const serviceAnchors=serviceGroup\.split/);
  assert.match(source,/const hnCandidates=serviceAnchors\.slice\(0,3\)/);
  assert.match(source,/const githubQuery=/);
});

test("TED and GDELT date formats normalize into valid timestamps",()=>{
  const ted=parseEvidenceDates("2026-12-31+01:00");
  const gdelt=parseEvidenceDates("20261231T193000Z");
  assert.equal(ted.length,1);assert.equal(gdelt.length,1);
  assert.equal(new Date(ted[0]).toISOString(),"2026-12-30T23:00:00.000Z");
  assert.equal(new Date(gdelt[0]).toISOString(),"2026-12-31T19:30:00.000Z");
});
test("TED procurement freshness accepts an open lot and rejects fully expired deadlines",()=>{
  assert.equal(isFreshProcurement({publishedAt:"2026-12-31+01:00",deadline:"2027-01-14+01:00 2027-01-12+01:00"}),true);
  assert.equal(isFreshProcurement({publishedAt:"2026-12-31+01:00",deadline:"2026-12-30+01:00 2026-12-31+01:00"}),false);
  assert.equal(isRecentPublicEvidence({publishedAt:"20261231T193000Z"}),true);
});
test("live Lithuania marketing strategy tender matches Growth without any media-production terms",()=>{
  const item={title:"Marketing and information campaign strategy development and technology marketing communication actions",summary:"Active public procurement notice; buyer Lithuanian Agrarian and Forest Sciences Centre; country Lithuania; deadline 2027-01-14+01:00; estimated value EUR 94,500"};
  assert.ok(serviceFitLabels(item).includes("Digital marketing and SEO"));
  assert.ok(relevance(item)>=4);
  assert.ok(!serviceFitLabels(item).some(label=>/video|graphics|creative studio/i.test(label)));
});

test("fresh Lithuanian technology marketing strategy tender is recognized as Growth work",()=>{
  const item={title:"Lithuania – Advertising and marketing services – Rinkodaros ir informacinės kampanijos strategijos išvystymo bei technologijų rinkodaros komunikacijos veiksmai",summary:"Active public procurement notice; buyer Lithuanian Agrarian and Forest Sciences Centre; deadline 2027-01-14+01:00; estimated value EUR 94,500"};
  assert.ok(serviceFitLabels(item).includes("Digital marketing and SEO"));
  assert.ok(relevance(item)>=4);
});

test("creative agency and media production procurement is excluded from the active service scope",()=>{
  const item={source:"TED Search API",title:"Lithuania – Advertising services – Kūrybinės agentūros paslaugos, integruotos rinkodaros ir komunikacijos projektams bei veiksmams įgyvendinti",summary:"Active public procurement notice; CPV 79341000; deadline 2027-01-29+02:00"};
  assert.deepEqual(serviceFitLabels(item),[]);
  assert.equal(relevance(item),0);
});
test("GitHub product discussions are not customer leads without an explicit agency or procurement request",()=>{
  const item={source:"GitHub Issues Search",title:"Flag suspected fraud on inbound leads and pause automated outreach until review",summary:"A seller needs help with website inquiry handling. Product decision requested: should a warning be advisory only?"};
  assert.deepEqual(serviceFitLabels(item),[]);
  assert.equal(relevance(item),0);
});
test("an explicit agency RFP from a public issue source remains eligible",()=>{
  const item={source:"GitHub Issues Search",title:"RFP: looking for a web development agency",summary:"Request for proposal for website development and landing page redesign."};
  assert.ok(serviceFitLabels(item).includes("Website and landing pages"));
  assert.ok(relevance(item)>=4);
});
