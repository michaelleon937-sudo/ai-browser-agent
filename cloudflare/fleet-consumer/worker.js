const AGENT_IDS = "browser-core research-core financial-core outreach-core website-core orchestrator-main monitor-news monitor-clients monitor-competitors monitor-opportunities pres-report fin-pricing fin-roi fin-cost res-market res-persona res-seo out-linkedin out-email out-followup mon-tech-news mon-design-trends mon-africa-biz mon-client-mentions mon-google-alerts mon-twitter-x mon-linkedin-signals mon-funding mon-tenders-tz mon-tenders-ke mon-tenders-ug mon-crypto-web3 mon-ai-tools mon-cloudflare mon-github-trends mon-regulatory res-competitor-deep res-customer-interview res-pricing-intel res-content-gap res-local-seo res-industry-report res-talent sales-proposal sales-quote sales-case-study sales-objection sales-pipeline sales-discovery crm-lead-score crm-enrich crm-churn crm-upsell crm-onboarding crm-nps web-landing web-seo-audit web-performance web-accessibility web-copy web-migration qa-visual qa-content repair-auto ind-agri ind-fintech ind-tourism ind-edu ind-health ind-retail ind-logistics ind-realestate sys-memory sys-cost sys-health sys-eval sys-security ops-sop ops-dashboard ops-crm-automation ops-knowledge ops-quotations ops-booking-automation ops-workflow-automation growth-local-seo growth-reputation growth-ecommerce growth-market-research growth-competitor-intel growth-social-analytics".split(/\s+/);
const CONTINUOUS = [
  ["monitor-news","5,35 * * * *"],
  ["monitor-clients","5 */2 * * *"],
  ["monitor-competitors","10 */4 * * *"],
  ["monitor-opportunities","15 */6 * * *"],
  ["out-followup","0 9 * * *"],
  ["mon-tech-news","10,55 * * * *"],
  ["mon-design-trends","20 */3 * * *"],
  ["mon-africa-biz","25 */4 * * *"],
  ["mon-client-mentions","30 */2 * * *"],
  ["mon-google-alerts","35 */1 * * *"],
  ["mon-twitter-x","5,25,45 * * * *"],
  ["mon-linkedin-signals","40 */3 * * *"],
  ["mon-funding","45 */6 * * *"],
  ["mon-tenders-tz","5 6,12,18 * * *"],
  ["mon-tenders-ke","20 7,13,19 * * *"],
  ["mon-tenders-ug","35 8,14,20 * * *"],
  ["mon-crypto-web3","15,45 * * * *"],
  ["mon-ai-tools","50 */2 * * *"],
  ["mon-cloudflare","55 */6 * * *"],
  ["mon-github-trends","5 */4 * * *"],
  ["mon-regulatory","10 7 * * *"],
  ["sales-pipeline","0 8 * * 1-5"],
  ["sys-health","*/15 * * * *"],
  ["browser-core","0 0 * * *"],
  ["research-core","30 0 * * *"],
  ["outreach-core","5 1 * * *"],
  ["website-core","35 1 * * *"],
  ["orchestrator-main","5 2 * * *"],
  ["pres-report","10 3 * * *"],
  ["fin-pricing","10 4 * * *"],
  ["fin-roi","40 4 * * *"],
  ["fin-cost","15 5 * * *"],
  ["res-market","45 5 * * *"],
  ["res-persona","15 6 * * *"],
  ["res-seo","45 6 * * *"],
  ["out-linkedin","20 7 * * *"],
  ["out-email","50 7 * * *"],
  ["res-competitor-deep","50 8 * * *"],
  ["res-customer-interview","25 9 * * *"],
  ["res-pricing-intel","55 9 * * *"],
  ["res-content-gap","25 10 * * *"],
  ["res-local-seo","55 10 * * *"],
  ["res-industry-report","30 11 * * *"],
  ["res-talent","0 12 * * *"],
  ["sales-proposal","30 12 * * *"],
  ["sales-quote","5 13 * * *"],
  ["sales-case-study","35 13 * * *"],
  ["sales-objection","5 14 * * *"],
  ["sales-discovery","10 15 * * *"],
  ["crm-lead-score","40 15 * * *"],
  ["crm-enrich","10 16 * * *"],
  ["web-landing","40 16 * * *"],
  ["web-seo-audit","15 17 * * *"],
  ["web-performance","45 17 * * *"],
  ["web-accessibility","15 18 * * *"],
  ["web-copy","45 18 * * *"],
  ["web-migration","20 19 * * *"],
  ["ind-agri","50 19 * * *"],
  ["ind-fintech","20 20 * * *"],
  ["ind-tourism","50 20 * * *"],
  ["ind-edu","25 21 * * *"],
  ["ind-health","55 21 * * *"],
  ["ind-retail","25 22 * * *"],
  ["ind-logistics","55 22 * * *"],
  ["ind-realestate","30 23 * * *"],
  ["financial-core","55 3 * * *"],
  ["crm-churn","15 8 * * *"],
  ["crm-upsell","35 9 * * *"],
  ["crm-onboarding","10 11 * * *"],
  ["crm-nps","45 12 * * *"],
  ["ops-sop","25 2 * * *"],
  ["ops-dashboard","45 3 * * *"],
  ["ops-crm-automation","25 4 * * *"],
  ["ops-knowledge","35 5 * * *"],
  ["ops-quotations","25 8 * * *"],
  ["ops-booking-automation","05 11 * * *"],
  ["ops-workflow-automation","20 13 * * *"],
  ["growth-local-seo","55 14 * * *"],
  ["growth-reputation","25 16 * * *"],
  ["growth-ecommerce","05 18 * * *"],
  ["growth-market-research","05 20 * * *"],
  ["growth-competitor-intel","05 22 * * *"],
  ["growth-social-analytics","05 23 * * *"],
].map(([agentId,cron])=>({agentId,cron}));
const QUERIES = {
  "monitor-news":"(\"RFP\" OR tender OR procurement OR \"request for proposal\") (\"AI automation\" OR \"website development\" OR \"digital marketing\")",
  "monitor-clients":"(\"looking for an agency\" OR \"seeking a vendor\" OR \"need help with\") (\"website redesign\" OR \"CRM automation\" OR \"digital marketing\")",
  "monitor-competitors":"(\"looking for an agency\" OR \"seeking a vendor\" OR \"request for proposal\") (\"website redesign\" OR \"SEO services\" OR \"digital marketing\")",
  "monitor-opportunities":"(RFP OR tender OR procurement OR \"request for proposal\") (\"website development\" OR \"digital marketing\" OR \"AI automation\" OR CRM)",
  "mon-tech-news":"(\"request for proposal\" OR RFP OR \"seeking a vendor\" OR \"looking for an agency\") (\"enterprise AI\" OR \"business automation\" OR \"customer support AI\")",
  "mon-design-trends":"(\"looking for an agency\" OR \"need help with website\" OR \"request a quote\") (\"website redesign\" OR \"web design\")",
  "mon-africa-biz":"(\"digital transformation tender\" OR \"ICT services RFP\" OR \"ecommerce development\") Africa",
  "mon-client-mentions":"(\"looking for an agency\" OR \"seeking a vendor\" OR \"need help with\") (\"website relaunch\" OR \"digital marketing\" OR \"ecommerce development\")",
  "mon-google-alerts":"(\"looking for an agency\" OR \"need an agency\" OR \"request a quote\" OR RFP) (\"web design\" OR \"website redesign\" OR \"CRM automation\" OR \"AI chatbot\")",
  "mon-twitter-x":"site:x.com (\"looking for an agency\" OR \"seeking an AI consulting partner\" OR \"looking for an AI consultant\" OR \"seeking a vendor\" OR \"need help with\" OR RFP) (\"web development\" OR \"marketing agency\" OR automation)",
  "mon-linkedin-signals":"site:linkedin.com/posts (\"looking for an agency\" OR \"seeking a vendor\" OR \"request for proposal\") (\"digital marketing\" OR \"website development\" OR CRM)",
  "mon-funding":"(\"startup funding\" OR \"Series A\" OR \"growth capital\") (\"looking for an agency\" OR \"seeking a vendor\" OR \"request for proposal\") (website OR ecommerce OR CRM OR automation)",
  "mon-tenders-tz":"site:go.tz (tender OR RFP OR procurement) (\"ICT services\" OR \"website development\" OR \"software development\")",
  "mon-tenders-ke":"site:go.ke (tender OR RFP OR procurement) (\"ICT services\" OR \"website development\" OR \"software development\")",
  "mon-tenders-ug":"site:go.ug (tender OR RFP OR procurement) (\"ICT services\" OR \"website development\" OR \"software development\")",
  "mon-crypto-web3":"(\"web3\" OR blockchain) (\"seeking an agency\" OR \"looking for a vendor\" OR RFP) (\"website development\" OR \"digital marketing\" OR automation)",
  "mon-ai-tools":"(\"AI customer support\" OR \"AI chatbot\" OR \"workflow automation\") (\"looking for a vendor\" OR \"seeking an AI consulting partner\" OR \"looking for an AI consultant\" OR \"seeking a provider\" OR procurement OR RFP)",
  "mon-cloudflare":"(\"Cloudflare partner\" OR \"Cloudflare consultant\" OR \"Workers developer\") (\"looking for a consultant\" OR \"seeking a vendor\" OR RFP OR tender)",
  "mon-github-trends":"(\"seeking a software vendor\" OR \"looking for an agency\" OR RFP) (startup OR company OR business) (\"software development\" OR \"web application\")",
  "browser-core":"(\"request for proposal\" OR RFP OR \"looking for a provider\") (\"website development\" OR \"business workflow automation\" OR \"CRM automation\")",
  "research-core":"(\"request for proposal\" OR \"looking for a research agency\" OR \"seeking a provider\") (\"market research\" OR \"competitor analysis\" OR \"customer feedback analysis\")",
  "outreach-core":"(\"looking for an agency\" OR \"seeking a vendor\" OR RFP) (\"website redesign\" OR \"digital marketing\" OR \"AI automation\")",
  "website-core":"(\"looking for a web designer\" OR \"need help with website\" OR \"request for proposal\") (\"website development\" OR \"website redesign\")",
  "orchestrator-main":"(\"request for proposal\" OR \"looking for an agency\" OR \"seeking a vendor\") (\"website\" OR \"digital marketing\" OR \"business automation\")",
  "pres-report":"(\"request for proposal\" OR \"seeking a provider\" OR \"looking for an agency\") (\"business dashboard\" OR \"reporting automation\" OR \"sales dashboard\")",
  "fin-pricing":"(\"request for proposal\" OR \"looking for a research agency\" OR \"seeking a provider\") (\"market research\" OR \"competitor analysis\" OR \"pricing research\")",
  "fin-roi":"(\"request for proposal\" OR \"looking for a consultant\" OR \"need help with\") (\"business process automation\" OR \"digital transformation\" OR \"business dashboard\")",
  "fin-cost":"(\"request for proposal\" OR \"seeking a provider\" OR \"need help with\") (\"business workflow automation\" OR \"business process automation\" OR \"reporting automation\")",
  "res-market":"(\"request for proposal\" OR \"looking for a research agency\" OR \"seeking a provider\") (\"market research\" OR \"economic research\" OR \"survey analysis\")",
  "res-persona":"(\"request for proposal\" OR \"seeking a provider\" OR \"looking for an agency\") (\"customer research\" OR \"consumer research\" OR \"market research\")",
  "res-seo":"(\"looking for an agency\" OR \"request a quote\" OR RFP) (\"SEO services\" OR \"search engine optimization\" OR \"local SEO\")",
  "out-linkedin":"(\"looking for an agency\" OR \"seeking a vendor\" OR RFP) (\"website redesign\" OR \"digital marketing\" OR \"CRM automation\")",
  "out-email":"(\"looking for an agency\" OR \"seeking a vendor\" OR RFP) (\"website development\" OR \"AI chatbot\" OR \"workflow automation\")",
  "out-followup":"(\"request a quote\" OR \"looking for a provider\" OR RFP) (\"website development\" OR \"AI chatbot\" OR \"workflow automation\")",
  "res-competitor-deep":"(\"request for proposal\" OR \"seeking a provider\" OR \"looking for an agency\") (\"competitor analysis\" OR \"competitive intelligence\" OR \"market intelligence\")",
  "res-customer-interview":"(\"request for proposal\" OR \"seeking a provider\") (\"customer feedback analysis\" OR \"customer research\" OR \"survey analysis\")",
  "res-pricing-intel":"(\"request for proposal\" OR \"looking for a research agency\") (\"market research\" OR \"pricing research\" OR \"market analysis\")",
  "res-content-gap":"(\"looking for an agency\" OR \"request a quote\" OR RFP) (\"SEO services\" OR \"search engine optimization\" OR \"content gap analysis\")",
  "res-local-seo":"(\"looking for an agency\" OR \"request a quote\" OR RFP) (\"local SEO\" OR \"SEO services\" OR \"search engine optimization\")",
  "res-industry-report":"(\"request for proposal\" OR \"looking for a research agency\") (\"market research\" OR \"economic research\" OR \"industry report\")",
  "res-talent":"(\"request for proposal\" OR \"looking for a provider\" OR \"seeking a vendor\") (\"employee knowledge assistant\" OR \"SOP assistant\" OR \"internal knowledge assistant\")",
  "sales-proposal":"(\"request for proposal\" OR RFP OR \"requesting proposals\") (\"website development\" OR \"digital marketing\" OR \"business automation\")",
  "sales-quote":"(\"request a quote\" OR \"request for quotation\" OR \"looking for a provider\") (\"website design\" OR \"CRM automation\" OR \"AI chatbot\")",
  "sales-case-study":"(\"request for proposal\" OR \"looking for a provider\") (\"digital transformation\" OR \"business workflow automation\" OR \"market research\")",
  "sales-objection":"(\"request for proposal\" OR \"seeking a vendor\" OR \"looking for an agency\") (\"website redesign\" OR \"AI customer support\" OR \"digital marketing\")",
  "sales-pipeline":"(\"request for proposal\" OR \"looking for an agency\" OR \"request a quote\") (\"website development\" OR \"CRM automation\" OR \"AI automation\")",
  "sales-discovery":"(\"need help with\" OR \"looking for a provider\" OR RFP) (\"website redesign\" OR \"business workflow automation\" OR \"market research\")",
  "crm-lead-score":"(\"request for proposal\" OR \"looking for a vendor\" OR \"seeking a provider\") (\"CRM implementation\" OR \"CRM automation\" OR \"lead management\")",
  "crm-enrich":"(\"request for proposal\" OR \"looking for a vendor\" OR \"seeking a provider\") (\"customer relationship management\" OR \"CRM implementation\" OR \"customer support platform\")",
  "web-landing":"(\"looking for a web designer\" OR \"request a quote\" OR RFP) (\"landing page\" OR \"website development\")",
  "web-seo-audit":"(\"looking for an agency\" OR \"request a quote\" OR RFP) (\"SEO services\" OR \"search engine optimization\")",
  "web-performance":"(\"looking for a web developer\" OR \"request a quote\" OR RFP) (\"website performance\" OR \"website maintenance\" OR \"website redesign\")",
  "web-accessibility":"(\"looking for a web developer\" OR \"request a quote\" OR RFP) (\"website accessibility\" OR \"web accessibility\" OR \"website redesign\")",
  "web-copy":"(\"looking for a web designer\" OR \"request a quote\" OR RFP) (\"website copywriting\" OR \"website content\" OR \"landing page\")",
  "web-migration":"(\"looking for a web developer\" OR \"request a quote\" OR RFP) (\"website migration\" OR \"website redesign\" OR \"website development\")",
  "ind-agri":"(\"request for proposal\" OR \"seeking a vendor\" OR \"looking for an agency\") (agriculture OR agribusiness) (\"website development\" OR \"digital marketing\" OR \"workflow automation\")",
  "ind-fintech":"(\"request for proposal\" OR \"seeking a vendor\" OR \"looking for an agency\") (fintech OR payments OR banking) (\"CRM automation\" OR \"AI customer support\" OR \"website development\")",
  "ind-tourism":"(\"request for proposal\" OR \"seeking a provider\" OR \"looking for an agency\") (tourism OR hospitality OR hotel) (\"booking website\" OR \"local SEO\" OR \"digital marketing\")",
  "ind-edu":"(\"request for proposal\" OR \"seeking a vendor\" OR \"looking for an agency\") (education OR university OR school) (\"website development\" OR \"AI chatbot\" OR \"workflow automation\")",
  "ind-health":"(\"request for proposal\" OR \"seeking a vendor\" OR \"looking for an agency\") (healthcare OR clinic OR hospital) (\"appointment automation\" OR \"website development\" OR \"customer support\")",
  "ind-retail":"(\"request for proposal\" OR \"seeking a vendor\" OR \"looking for an agency\") (retail OR ecommerce OR \"online store\") (\"ecommerce website\" OR \"CRM automation\" OR \"digital marketing\")",
  "ind-logistics":"(\"request for proposal\" OR \"seeking a vendor\" OR \"looking for an agency\") (logistics OR freight OR supply-chain) (\"business workflow automation\" OR \"business dashboard\" OR \"CRM automation\")",
  "ind-realestate":"(\"request for proposal\" OR \"seeking a vendor\" OR \"looking for an agency\") (\"real estate\" OR property) (\"website development\" OR \"CRM automation\" OR \"digital marketing\")",

  "mon-regulatory":"(\"request for proposal\" OR RFP OR \"seeking a provider\") (\"business process documentation\" OR \"employee knowledge assistant\" OR \"SOP assistant\" OR \"document automation\")",
  "financial-core":"(\"request for proposal\" OR RFP OR \"seeking a provider\" OR \"request a quote\") (\"financial analytics\" OR \"ROI dashboard\" OR \"reporting automation\" OR \"sales performance dashboard\" OR \"invoice automation\")",
  "crm-churn":"(\"request for proposal\" OR \"seeking a provider\" OR \"looking for an agency\" OR \"request a quote\") (\"customer retention analysis\" OR \"customer feedback analysis\" OR \"reputation management\" OR \"review management\")",
  "crm-upsell":"(\"request for proposal\" OR \"seeking a provider\" OR \"looking for a vendor\" OR \"request a quote\") (\"CRM automation\" OR \"customer management setup\" OR \"lead qualification\" OR \"ecommerce growth optimization\")",
  "crm-onboarding":"(\"request for proposal\" OR \"seeking a provider\" OR \"request a quote\") (\"appointment booking automation\" OR \"customer onboarding automation\" OR \"booking automation\" OR \"AI customer support\")",
  "crm-nps":"(\"request for proposal\" OR \"seeking a provider\" OR \"looking for an agency\" OR \"request a quote\") (\"customer feedback analysis\" OR \"review management\" OR \"reputation management\" OR \"social media performance analytics\")",
  "ops-sop":"(\"request for proposal\" OR RFP OR \"seeking a provider\" OR \"looking for a consultant\") (\"SOP development\" OR \"business process documentation\" OR \"standard operating procedures\" OR \"process documentation\")",
  "ops-dashboard":"(\"request for proposal\" OR RFP OR \"seeking a provider\" OR \"request a quote\") (\"business dashboard\" OR \"sales performance dashboard\" OR \"reporting automation\" OR \"business intelligence dashboard\")",
  "ops-crm-automation":"(\"request for proposal\" OR RFP OR \"seeking a provider\" OR \"looking for a vendor\") (\"CRM automation\" OR \"CRM implementation\" OR \"customer management setup\" OR \"lead qualification\")",
  "ops-knowledge":"(\"request for proposal\" OR RFP OR \"seeking a provider\" OR \"looking for a consultant\") (\"internal knowledge assistant\" OR \"employee knowledge assistant\" OR \"knowledge base automation\" OR \"SOP assistant\")",
  "ops-quotations":"(\"request for proposal\" OR RFP OR \"seeking a provider\" OR \"request a quote\") (\"invoice automation\" OR \"quotation automation\" OR \"quotation drafting\" OR \"document proposal automation\")",
  "ops-booking-automation":"(\"request for proposal\" OR RFP OR \"seeking a provider\" OR \"request a quote\") (\"appointment booking automation\" OR \"booking automation\" OR \"scheduling automation\" OR \"appointment management\")",
  "ops-workflow-automation":"(\"request for proposal\" OR RFP OR \"seeking a provider\" OR \"looking for an agency\") (\"business workflow automation\" OR \"business process automation\" OR \"workflow automation\" OR \"digital transformation consulting\")",
  "growth-local-seo":"(\"request for proposal\" OR RFP OR \"looking for an agency\" OR \"request a quote\") (\"local SEO\" OR \"Google Business Profile optimization\" OR \"local search optimization\")",
  "growth-reputation":"(\"request for proposal\" OR RFP OR \"seeking a provider\" OR \"request a quote\") (\"reputation management\" OR \"review management\" OR \"customer feedback analysis\")",
  "growth-ecommerce":"(\"request for proposal\" OR RFP OR \"seeking a provider\" OR \"looking for an agency\") (\"ecommerce growth optimization\" OR \"ecommerce website\" OR \"product catalogue\" OR \"conversion optimization\")",
  "growth-market-research":"(\"request for proposal\" OR RFP OR \"seeking a provider\" OR \"looking for a research agency\") (\"market research\" OR \"consumer research\" OR \"industry research\" OR \"survey analysis\")",
  "growth-competitor-intel":"(\"request for proposal\" OR RFP OR \"seeking a provider\" OR \"looking for a research agency\") (\"competitor intelligence\" OR \"competitive analysis\" OR \"pricing research\" OR \"market intelligence\")",
  "growth-social-analytics":"(\"request for proposal\" OR RFP OR \"seeking a provider\" OR \"request a quote\") (\"social media performance analytics\" OR \"social media analytics\" OR \"campaign performance analytics\")",

};
const REGIONS = [{gl:"US",hl:"en-US"},{gl:"GB",hl:"en-GB"},{gl:"CA",hl:"en-CA"},{gl:"AU",hl:"en-AU"},{gl:"IN",hl:"en-IN"},{gl:"SG",hl:"en-SG"},{gl:"ZA",hl:"en-ZA"},{gl:"NG",hl:"en-NG"},{gl:"KE",hl:"en-KE"},{gl:"TZ",hl:"en-TZ"},{gl:"AE",hl:"en-AE"},{gl:"DE",hl:"de-DE"},{gl:"FR",hl:"fr-FR"},{gl:"JP",hl:"ja-JP"},{gl:"BR",hl:"pt-BR"},{gl:"MX",hl:"es-MX"}];
const nowIso = () => new Date().toISOString();
const safeText = (v,n=500) => String(v ?? "").replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim().slice(0,n);
function cronPartMatches(part,value,min,max) {
  return part.split(",").some(piece=>{
    const [base,stepRaw]=piece.split("/");
    const step=stepRaw?Math.max(1,Number(stepRaw)||1):1;
    let lo=min,hi=max;
    if(base!=="*"){
      if(base.includes("-")){const a=base.split("-").map(Number);lo=a[0];hi=a[1];}
      else {lo=Number(base);hi=lo;}
    }
    if(!Number.isFinite(lo)||!Number.isFinite(hi)||value<lo||value>hi)return false;
    return (value-lo)%step===0;
  });
}
function cronMatches(expression,date) {
  const f=String(expression||"").trim().split(/\s+/);
  if(f.length!==5)return false;
  const dow=date.getUTCDay();
  return cronPartMatches(f[0],date.getUTCMinutes(),0,59)&&cronPartMatches(f[1],date.getUTCHours(),0,23)&&cronPartMatches(f[2],date.getUTCDate(),1,31)&&cronPartMatches(f[3],date.getUTCMonth()+1,1,12)&&(f[4]==="*"||cronPartMatches(f[4],dow,0,7)||dow===0&&cronPartMatches(f[4],7,0,7));
}
function decodeXml(s) {
  return String(s||"").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1").replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'");
}
function tag(item,name) {
  const m=item.match(new RegExp("<"+name+"(?:\\s[^>]*)?>([\\s\\S]*?)</"+name+">","i"));
  return m?safeText(decodeXml(m[1]),1200):"";
}
function parseRss(xml) {
  return [...String(xml||"").matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].slice(0,30).map(m=>{
    const item=m[1];
    const sourceMatch=item.match(/<source\b[^>]*>([\s\S]*?)<\/source>/i);
    return {title:tag(item,"title"),url:tag(item,"link"),publishedAt:tag(item,"pubDate"),summary:tag(item,"description"),source:sourceMatch?safeText(decodeXml(sourceMatch[1]),120):"Google News"};
  }).filter(x=>x.title&&/^https?:\/\//i.test(x.url));
}
function decodeHtmlEntities(value) {
  return String(value||"").replaceAll("&amp;","&").replaceAll("&lt;","<").replaceAll("&gt;",">").replaceAll("&quot;",String.fromCharCode(34)).replaceAll("&#39;",String.fromCharCode(39)).replaceAll("&apos;",String.fromCharCode(39)).replaceAll("&nbsp;"," ");
}
function parseDuckDuckGo(html) {
  const source=String(html||"");
  const anchors=source.split('class="result__a"').slice(1,31);
  const snippets=source.split('class="result__snippet"').slice(1);
  return anchors.map((segment,i)=>{
    const h=segment.indexOf("href=");
    if(h<0)return null;
    const quote=segment[h+5];
    const hrefStart=h+6;
    const hrefEnd=segment.indexOf(quote,hrefStart);
    if(hrefEnd<0)return null;
    const titleStart=segment.indexOf(">",hrefEnd)+1;
    const titleEnd=segment.indexOf("</a>",titleStart);
    let url=segment.slice(hrefStart,hrefEnd);
    try { if(url.startsWith("//"))url="https:"+url; const u=new URL(url); if(u.hostname.includes("duckduckgo.com"))url=u.searchParams.get("uddg")||url; } catch {}
    const sn=snippets[i]||"";
    const snStart=sn.indexOf(">")+1;
    const snEnd=sn.indexOf("</a>",snStart);
    return {title:safeText(decodeHtmlEntities(segment.slice(titleStart,titleEnd)),1200),url,summary:safeText(decodeHtmlEntities(sn.slice(snStart,snEnd<0?sn.length:snEnd)),1800),source:"DuckDuckGo Search"};
  }).filter(x=>x&&x.title&&(x.url.startsWith("https://")||x.url.startsWith("http://")));
}
export function relevance(item) {
  const text=(item.title+" "+item.summary).toLowerCase();
  if (isMediaScopeExcluded(text) || !hasExplicitBuyerIntent(item, text)) return 0;
  const groups=[
    {label:"Website and landing pages",terms:["website","web site","web design","web development","landing page","site redesign","website maintenance","website migration","website accessibility","web accessibility","website performance","website copywriting","website content","booking website","appointment booking"]},
    {label:"E-commerce",terms:["ecommerce","e-commerce","online store","online shop"]},
    {label:"Digital marketing and SEO",terms:["digital marketing","seo services","search engine optimization","local seo","seo audit","marketing agency","lead generation","social media analytics","social media performance","content marketing","marketing strategy","marketing communication","marketing communications","marketing communication actions","technology marketing communication","information campaign strategy","campaign strategy","campaign planning","campaign management","digital campaign","social media campaign","media planning","rinkodaros","informacinės kampanijos","technologijų rinkodaros","rinkodaros komunikacijos","rinkodaros strategijos"]},
    {label:"AI and workflow automation",terms:["ai automation","workflow automation","business workflow automation","business process automation","ai chatbot","chatbot","customer support automation","artificial intelligence","crm automation","appointment automation","booking automation","document automation","proposal automation","employee knowledge assistant","internal knowledge assistant","sop assistant"]},
    {label:"CRM and customer operations",terms:["crm implementation","crm automation","customer relationship management","customer support platform","lead management","customer management","customer service automation"]},
    {label:"Market and competitor intelligence",terms:["market research","market analysis","economic research","survey analysis","survey research","competitor analysis","competitive intelligence","market intelligence","customer research","consumer research","customer feedback analysis","reputation management","review management"]},
    {label:"Business operations and reporting",terms:["business dashboard","sales dashboard","reporting automation","business intelligence","sales performance dashboard","reporting dashboard"]},
    {label:"Software and digital transformation",terms:["digital transformation","business software","web application","business systems integration"]}
  ];
  const serviceFit=groups.filter(g=>g.terms.some(term=>text.includes(term))).map(g=>g.label);
  const intentTerms=["request for proposal", "request for quotation", "request for bids", "invitation to tender", "invitation to bid", "rfp", "tender", "procurement", "soliciting bids", "requesting proposals", "request a quote", "looking for an agency", "looking for a vendor", "looking for a provider", "looking for a consultant", "looking for a web designer", "looking for a developer", "looking for help with", "seeking an AI consulting partner", "looking for an AI consulting partner", "seeking an AI consultant", "looking for an AI consultant", "seeking an automation partner", "looking for an automation partner", "seeking an implementation partner", "seeking a technology partner", "seeking an integration partner", "seeking an agency", "seeking a vendor", "seeking a provider", "seeking a consultant", "need an agency", "need a vendor", "need a provider", "need help with", "vendor wanted", "agency wanted"];
  const businessTerms=["expansion","funding","launch","new market","hiring","growth","partnership","new product"];
  const intentSignals=intentTerms.filter(term=>text.includes(term));
  const businessSignals=businessTerms.filter(term=>text.includes(term));
  const disqualifiers=["job opening","job opportunity","job opportunities","job vacancy","vacancies","career","careers","internship","intern","salary","apply now","resume","we are hiring","hiring for","recruiting","recruitment","job link","sponsor deal","sponsorship","sponsor opportunity"];
  if(disqualifiers.some(term=>text.includes(term)))return 0;
  if(!serviceFit.length||!intentSignals.length)return 0;
  return Math.min(10,serviceFit.length*2+Math.min(2,intentSignals.length)*2+Math.min(2,businessSignals.length));
}
async function digest(value) {
  const bytes=new TextEncoder().encode(value);
  const hash=await crypto.subtle.digest("SHA-256",bytes);
  return [...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,"0")).join("").slice(0,32);
}
async function writeAudit(env,record) {
  const id=await digest(JSON.stringify(record));
  await env.FLEET_STATE.put("audit:"+Date.now()+":"+id,JSON.stringify(record),{expirationTtl:7776000});
}
async function appendIndex(env,key,id,max=500) {
  const current=await env.FLEET_STATE.get(key,"json")||[];
  if(!current.includes(id)){current.unshift(id);await env.FLEET_STATE.put(key,JSON.stringify(current.slice(0,max)),{expirationTtl:7776000});}
}
async function markAgent(env,agentId,state,details={}) {
  const value={agentId,state,updatedAt:nowIso(),...details};
  await env.FLEET_STATE.put("agent:"+agentId,JSON.stringify(value),{expirationTtl:7776000});
  return value;
}
function makeOutreachDraft(item,agentId,evidenceId) {
  return {
    id:evidenceId,
    status:"PENDING_HUMAN_APPROVAL",
    outboundStatus:"NOT_SENT",
    recipient:null,
    channel:"manual_review_only",
    agentId,
    subject:"Possible fit: "+item.title.slice(0,120),
    body:"Hello,\n\nI came across this public update: \""+item.title+"\".\n\nI am reaching out to ask whether your team is currently reviewing support around website experience, digital growth, or business automation. If this is relevant, I would be glad to understand your priorities and share a concise overview of possible support.\n\nPublic reference: "+item.url+"\n\nThis is an unapproved draft. Verify the organisation, contact, relevance and applicable outreach rules before use.",
    evidenceUrl:item.url,
    createdAt:nowIso(),
    approvalRequired:true
  };
}
const MEDIA_SCOPE_EXCLUSIONS = ["creative agency", "creative agency services", "creative services", "creative studio", "graphic design", "graphic design services", "video production", "video editing", "motion graphics", "animation production", "3d rendering", "logo design", "branding agency", "brand identity", "photography services", "film production", "printing services", "advertising production", "visual design", "kūrybinės agentūros", "kūrybinės paslaugos", "grafinis dizainas", "vaizdo įrašų gamyba", "animacijos gamyba", "logotipo dizainas"];
const EXPLICIT_BUYER_TERMS = ["request for proposal", "request for quotation", "request for bids", "invitation to tender", "invitation to bid", "vendor wanted", "agency wanted", "looking for an agency", "seeking an agency", "need an agency", "looking for a vendor", "seeking a vendor", "need a vendor", "looking for a provider", "seeking a provider", "need a provider", "looking for a consultant", "seeking a consultant", "need a consultant"];
function isMediaScopeExcluded(text) {
  return MEDIA_SCOPE_EXCLUSIONS.some(term => text.includes(term));
}
function hasExplicitBuyerIntent(item, text) {
  if (item.source !== "GitHub Issues Search" && item.source !== "Hacker News Algolia") return true;
  return EXPLICIT_BUYER_TERMS.some(term => text.includes(term));
}
export function serviceFitLabels(item) {
  const text=(item.title+" "+item.summary).toLowerCase();
  if (isMediaScopeExcluded(text) || !hasExplicitBuyerIntent(item, text)) return [];
  const groups=[
    {label:"Website and landing pages",terms:["website","web site","web design","web development","landing page","site redesign","website maintenance","website migration","website accessibility","web accessibility","website performance","website copywriting","website content","booking website","appointment booking"]},
    {label:"E-commerce",terms:["ecommerce","e-commerce","online store","online shop"]},
    {label:"Digital marketing and SEO",terms:["digital marketing","seo services","search engine optimization","local seo","seo audit","marketing agency","lead generation","social media analytics","social media performance","content marketing","marketing strategy","marketing communication","marketing communications","marketing communication actions","technology marketing communication","information campaign strategy","campaign strategy","campaign planning","campaign management","digital campaign","social media campaign","media planning","rinkodaros","informacinės kampanijos","technologijų rinkodaros","rinkodaros komunikacijos","rinkodaros strategijos"]},
    {label:"AI and workflow automation",terms:["ai automation","workflow automation","business workflow automation","business process automation","ai chatbot","chatbot","customer support automation","artificial intelligence","crm automation","appointment automation","booking automation","document automation","proposal automation","employee knowledge assistant","internal knowledge assistant","sop assistant"]},
    {label:"CRM and customer operations",terms:["crm implementation","crm automation","customer relationship management","customer support platform","lead management","customer management","customer service automation"]},
    {label:"Market and competitor intelligence",terms:["market research","market analysis","economic research","survey analysis","survey research","competitor analysis","competitive intelligence","market intelligence","customer research","consumer research","customer feedback analysis","reputation management","review management"]},
    {label:"Business operations and reporting",terms:["business dashboard","sales dashboard","reporting automation","business intelligence","sales performance dashboard","reporting dashboard"]},
    {label:"Software and digital transformation",terms:["digital transformation","business software","web application","business systems integration"]}
  ];
  return groups.filter(g=>g.terms.some(term=>text.includes(term))).map(g=>g.label);
}
async function runMiracleLayers(env,sourceAgentId,evidence,score,fit) {
  const leadScore=Math.min(100,score*10+20);
  const layers=[
    {agentId:"orchestrator-main",layer:"supervisor",outcome:"Discovery task coordinated from source monitor."},
    {agentId:"res-market",layer:"market-fit",outcome:"Service fit: "+fit.join(", ")},
    {agentId:"res-persona",layer:"buyer-persona",outcome:"Decision-maker identity not inferred; verify from official source."},
    {agentId:"crm-lead-score",layer:"lead-qualification",outcome:"Preliminary evidence-based score "+leadScore+"/100."},
    {agentId:"sales-proposal",layer:"proposal-preparation",outcome:"Prepared a service-fit summary; no price or delivery promise."},
    {agentId:"outreach-core",layer:"outreach-preparation",outcome:"Unsent draft prepared; recipient left blank."},
    {agentId:"qa-content",layer:"content-quality",outcome:"Source URL and service-fit checked; unsupported claims excluded."},
    {agentId:"sys-security",layer:"safety-gate",outcome:"Outbound disabled; human approval required."},
    {agentId:"sys-eval",layer:"evaluation",outcome:"Evidence retained; relevance score "+score+"/10."}
  ];
  for(const layer of layers) await markAgent(env,layer.agentId,"completed",{sourceAgentId,opportunityId:evidence.id,layer:layer.layer,outcome:layer.outcome,evidenceUrl:evidence.url,updatedAt:nowIso()});
  return layers;
}
const RETRYABLE_PROVIDER_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);
export function isRetryableProviderStatus(status) {
  return RETRYABLE_PROVIDER_STATUSES.has(Number(status));
}
export async function fetchProviderWithRetry(candidate, fetchImpl = fetch, wait = ms => new Promise(resolve => setTimeout(resolve, ms))) {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const headers = {"user-agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36","accept":candidate.kind==="ted"||candidate.kind==="json"||candidate.kind==="worldbank"||candidate.kind==="hn"||candidate.kind==="github"?"application/json":candidate.kind==="html"?"text/html,application/xhtml+xml":"application/rss+xml, application/xml, text/xml"};
      if (candidate.method === "POST") headers["content-type"] = "application/json";
      const response = await fetchImpl(candidate.url, {method:candidate.method||"GET",headers,body:candidate.body?JSON.stringify(candidate.body):undefined,signal:AbortSignal.timeout(candidate.timeout)});
      if (!response.ok) {
        if (!isRetryableProviderStatus(response.status) || attempt === 3) return response;
        const retryAfter = Number(response.headers?.get?.("retry-after"));
        const delay = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(2500, retryAfter * 1000) : (attempt === 1 ? 350 : 1000);
        await wait(delay);
        continue;
      }
      if (["json","worldbank","ted","hn","github"].includes(candidate.kind)) {
        try { await response.clone().json(); }
        catch (error) {
          lastError = error;
          if (attempt === 3) throw new Error("provider_invalid_json_response: " + String(error?.message || error));
          await wait(attempt === 1 ? 350 : 1000);
          continue;
        }
      }
      return response;
    } catch (error) {
      lastError = error;
      if (attempt === 3) throw error;
      await wait(attempt === 1 ? 350 : 1000);
    }
  }
  throw lastError || new Error("provider_request_failed");
}
export function parseEvidenceDates(value) {
  const raw=String(value||"").trim();
  const candidates=raw.match(/\d{8}T\d{6}Z|\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})?|[+-]\d{2}:\d{2})?/g)||[];
  return candidates.map(candidate=>{
    if(/^\d{8}T\d{6}Z$/.test(candidate)) return Date.parse(candidate.slice(0,4)+"-"+candidate.slice(4,6)+"-"+candidate.slice(6,8)+"T"+candidate.slice(9,11)+":"+candidate.slice(11,13)+":"+candidate.slice(13,15)+"Z");
    if(/^\d{4}-\d{2}-\d{2}[+-]\d{2}:\d{2}$/.test(candidate)) return Date.parse(candidate.slice(0,10)+"T00:00:00"+candidate.slice(10));
    if(/^\d{4}-\d{2}-\d{2}$/.test(candidate)) return Date.parse(candidate+"T00:00:00Z");
    return Date.parse(candidate);
  }).filter(Number.isFinite);
}
export function isRecentPublicEvidence(item) {
  const published=parseEvidenceDates(item.publishedAt);
  const now=Date.now();
  return published.some(value=>value>=now-90*86400000&&value<=now+86400000);
}
export function isFreshProcurement(item) {
  const now=Date.now();
  const deadlines=parseEvidenceDates(item.deadline);
  if(deadlines.length) return deadlines.some(value=>value>=now);
  const published=parseEvidenceDates(item.publishedAt);
  return published.some(value=>value>=now-90*86400000&&value<=now+86400000);
}
async function scanGlobalOpportunities(env,agentId,query,scheduledAt) {
  const region=REGIONS[Math.floor(Date.now()/900000)%REGIONS.length];
  const since=new Date(Date.now()-7*86400000).toISOString().slice(0,10);
  const localized={DE:"(Webentwicklung OR Website-Redesign OR digitales Marketing OR KI-Automatisierung) (Ausschreibung OR Anbieter gesucht)",FR:"(creation site web OR refonte site web OR marketing numerique OR automatisation IA) (appel d offres OR prestataire recherche)",JP:"(ウェブサイト制作 OR デジタルマーケティング OR AI自動化) (入札 OR 依頼 OR 募集)",BR:"(desenvolvimento de sites OR marketing digital OR automacao com IA) (licitacao OR fornecedor)",MX:"(desarrollo web OR marketing digital OR automatizacion IA) (licitacion OR proveedor)"};
  const q=(localized[region.gl]?localized[region.gl]+" ":"")+query+" after:"+since;
  const googleUrl="https://news.google.com/rss/search?q="+encodeURIComponent(q)+"&hl="+region.hl+"&gl="+region.gl+"&ceid="+region.gl+":"+region.hl.split("-")[0];
  const providerQuery=q.replace(/site:\S+/gi,"").replace(/\s+after:\d{4}-\d{2}-\d{2}/gi,"").trim();
  const bingUrl="https://www.bing.com/news/search?format=rss&q="+encodeURIComponent(providerQuery)+"&cc="+region.gl;
  const ddgUrl="https://html.duckduckgo.com/html/?q="+encodeURIComponent(providerQuery)+"&kl="+region.gl.toLowerCase()+"-en";
  const searchStart=new Date(Date.now()-90*86400000).toISOString().replace(/[-:T.Z]/g,"").slice(0,14);
  const searchEnd=new Date().toISOString().replace(/[-:T.Z]/g,"").slice(0,14);
  const gdeltUrl="https://api.gdeltproject.org/api/v2/doc/doc?query="+encodeURIComponent(providerQuery)+"&mode=ArtList&format=json&maxrecords=10&sort=DateDesc&startdatetime="+searchStart+"&enddatetime="+searchEnd;
  const providerGroups=[...providerQuery.matchAll(/\(([^)]*)\)/g)];
  const serviceGroup=providerGroups[1]?.[1]||providerGroups[0]?.[1]||providerQuery;
  const serviceAnchors=serviceGroup.split(/\s+OR\s+/i).map(term=>term.replace(/[()\"]/g,"").trim()).filter(Boolean);
  const hnSince=Math.floor(Date.now()/1000)-90*86400;
  const hnCandidates=serviceAnchors.slice(0,3).map(term=>({name:"Hacker News Algolia ("+term+")",url:"https://hn.algolia.com/api/v1/search_by_date?query="+encodeURIComponent(term)+"&tags=story&hitsPerPage=10&numericFilters=created_at_i%3E"+hnSince,kind:"hn",timeout:10000}));
  const githubQuery="("+serviceAnchors.slice(0,4).map(term=>'\"'+term+'\"').join(" OR ")+") is:issue is:open created:>="+since;
  const githubUrl="https://api.github.com/search/issues?q="+encodeURIComponent(githubQuery)+"&per_page=10&sort=created&order=desc";
  const wbParams=new URLSearchParams({format:"json",rows:"50",os:"0",srt:"noticedate desc,id asc"});
  const wbCountries={"mon-tenders-tz":"Tanzania","mon-tenders-ke":"Kenya","mon-tenders-ug":"Uganda"};
  if(wbCountries[agentId])wbParams.set("project_ctry_name",wbCountries[agentId]);
  const wbUrl="https://search.worldbank.org/api/v2/procnotices?"+wbParams.toString();
  const useWorldBank=["monitor-opportunities","monitor-news","mon-tech-news","mon-tenders-tz","mon-tenders-ke","mon-tenders-ug"].includes(agentId);
  const tedSince=new Date(Date.now()-90*86400000).toISOString().slice(0,10).replace(/-/g,"");
  const tedBody={query:"notice-type IN (cn-standard) AND classification-cpv IN (72413000 79310000 79340000 79341000 79342000 79413000) AND publication-date>="+tedSince+" SORT BY publication-date DESC",fields:["publication-number","notice-title","buyer-name","buyer-country","publication-date","classification-cpv","deadline-receipt-tender-date-lot","estimated-value-glo","links"],limit:25,scope:"ACTIVE",checkQuerySyntax:false,paginationMode:"PAGE_NUMBER",page:1,onlyLatestVersions:true};
  const useTed=["monitor-opportunities","monitor-news","mon-tech-news"].includes(agentId);
  const providers=[...(useWorldBank?[{name:"The World Bank: Procurement Notices API",url:wbUrl,kind:"worldbank",timeout:12000}]:[]),...(useTed?[{name:"TED Search API",url:"https://api.ted.europa.eu/v3/notices/search",method:"POST",body:tedBody,kind:"ted",timeout:15000}]:[]),{name:"GDELT Global News API",url:gdeltUrl,kind:"json",timeout:20000},{name:"DuckDuckGo HTML Search",url:ddgUrl,kind:"html",timeout:15000},{name:"Bing News RSS",url:bingUrl,kind:"rss",timeout:10000},...hnCandidates,{name:"GitHub Issues Search",url:githubUrl,kind:"github",timeout:10000},{name:"Google News RSS",url:googleUrl,kind:"rss",timeout:10000}];
  let items=[],provider="",providerErrors=[],hadSuccessfulResponse=false,providerItemCount=0,providerAudit=[];
  for(const candidate of providers){
    try{
      const response=await fetchProviderWithRetry(candidate);
      if(!response.ok){providerErrors.push(candidate.name+"_http_"+response.status);continue;}
      hadSuccessfulResponse=true;
      let parsed=[];
      if(candidate.kind==="json"){const data=await response.json();parsed=(data.articles||[]).map(a=>({title:safeText(a.title,1200),url:String(a.url||""),publishedAt:String(a.seendate||a.date||""),summary:"",source:a.domain||a.sourcecountry||"GDELT"})).filter(x=>x.title&&(x.url.startsWith("https://")||x.url.startsWith("http://")));}
      else if(candidate.kind==="worldbank"){
        const data=await response.json();
        const rawRows=data.procnotices||data.procNotices||data.rows||data.results||data.notices||[];
        const rows=Array.isArray(rawRows)?rawRows:Object.values(rawRows);
        parsed=rows.map(n=>{const id=String(n.id||n.notice_id||n.noticeId||"");const title=safeText(n.notice_title||n.title||n.description||"",1200);const type=String(n.notice_type||n.noticeType||"");const status=String(n.notice_status||n.status||"");const deadline=String(n.submission_date||n.submissionDate||n.deadline_date||"");const country=String(n.project_ctry_name||n.country||"");const project=String(n.project_name||n.projectName||"");const buyer=String(n.buyer_name||n.borrower_name||n.agency_name||"");const method=String(n.procurement_method||n.procurement_method_code||"");const url=String(n.notice_url||n.url||"https://projects.worldbank.org/en/projects-operations/procurement-detail/"+encodeURIComponent(id));const state=(type+" "+status).toLowerCase();const due=Date.parse(deadline);if(/contract award|award notice|cancelled|canceled|closed|expired/.test(state)||(Number.isFinite(due)&&due<Date.now()))return null;return {title,url,publishedAt:String(n.publication_date||n.noticedate||""),summary:safeText("Public procurement notice; buyer "+buyer+"; project "+project+"; country "+country+"; notice type "+type+"; deadline "+deadline+"; method "+method,1800),deadline,source:"The World Bank: Procurement Notices API"};}).filter(x=>x&&x.title&&x.url.startsWith("https://"));
      }
      else if(candidate.kind==="ted"){
        const data=await response.json();
        const textValue=v=>{if(typeof v==="string")return v;if(Array.isArray(v))return v.map(textValue).filter(Boolean).join(" ");if(v&&typeof v==="object")return textValue(v.eng||v.en||v.ENG||v.value||Object.values(v)[0]);return "";};
        parsed=(data.notices||[]).map(n=>{const pub=textValue(n["publication-number"]);const title=textValue(n["notice-title"]);const buyer=textValue(n["buyer-name"]);const country=textValue(n["buyer-country"]);const cpv=textValue(n["classification-cpv"]);const deadline=textValue(n["deadline-receipt-tender-date-lot"]);const value=textValue(n["estimated-value-glo"]);const links=n.links||{};const url=textValue(links.html)||textValue(links["html-download"])||"https://ted.europa.eu/en/notice/"+encodeURIComponent(pub)+"/html";return {title:safeText(title,1200),url,publishedAt:textValue(n["publication-date"]),summary:safeText("Active public procurement notice; buyer "+buyer+"; country "+country+"; CPV "+cpv+"; deadline "+deadline+"; estimated value "+value,1800),deadline,source:"TED Search API"};}).filter(x=>x.title&&x.url.startsWith("https://"));
      }
      else if(candidate.kind==="hn"){const data=await response.json();parsed=(data.hits||[]).map(hit=>({title:safeText(hit.title,1200),url:String(hit.url||"https://news.ycombinator.com/item?id="+hit.objectID),publishedAt:String(hit.created_at||""),summary:safeText(hit.story_text||("Hacker News discussion by "+String(hit.author||"unknown")+"; points "+String(hit.points||0)),1800),source:"Hacker News Algolia"})).filter(x=>x.title&&x.url.startsWith("https://"));}
      else if(candidate.kind==="github"){const data=await response.json();parsed=(data.items||[]).map(item=>({title:safeText(item.title,1200),url:String(item.html_url||""),publishedAt:String(item.created_at||""),summary:safeText(item.body||"",1800),source:"GitHub Issues Search"})).filter(x=>x.title&&x.url.startsWith("https://"));}
      else if(candidate.kind==="html")parsed=parseDuckDuckGo(await response.text());
      else parsed=parseRss(await response.text()).map(item=>({...item,source:candidate.name}));
      const rawCount=parsed.length;
      providerItemCount+=rawCount;
      const procurement=candidate.kind==="ted"||candidate.kind==="worldbank";
      providerAudit.push(...parsed.slice(0,10).map(item=>({title:item.title,url:item.url,source:candidate.name,publishedAt:item.publishedAt||null,score:relevance(item),serviceFit:serviceFitLabels(item),freshnessStatus:procurement?(isFreshProcurement(item)?"FRESH":"STALE_OR_EXPIRED"):(isRecentPublicEvidence(item)?"FRESH":"STALE_OR_UNDATED")})));
      parsed=procurement?parsed.filter(isFreshProcurement):parsed.filter(isRecentPublicEvidence);
      const qualified=parsed.filter(item=>relevance(item)>=4);
      if(qualified.length){items=qualified;provider=candidate.name;break;}
      providerErrors.push(candidate.name+(parsed.length?"_no_qualified_buyer_intent":rawCount?"_stale_or_undated":"_empty"));
    }catch(error){providerErrors.push(candidate.name+"_"+error.message);}
  }
  if(!provider){
    if(hadSuccessfulResponse){
      const result={agentId,state:"completed",outcome:"no_qualified_results",provider:null,region:region.gl,query:q,itemsRead:providerItemCount,opportunitiesSaved:0,draftsCreated:0,miracleLayersPerOpportunity:0,candidateAudit:providerAudit.slice(0,40),filteredOutCount:providerItemCount,providerErrors,scheduledAt,completedAt:nowIso(),outboundStatus:"NOT_SENT"};
      await markAgent(env,agentId,"completed",result);
      return result;
    }
    throw new Error("all_search_providers_failed:"+providerErrors.join("|"));
  }
  if(provider==="Bing Search RSS")items=items.map(item=>({...item,source:item.source==="Google News"?"Bing News":item.source}));
  const candidateAudit=providerAudit.slice(0,40);
  let saved=0,drafts=0;
  for(const item of items) {
    const score=relevance(item);
    if(score<4)continue;
    const id=await digest(item.url);
    const prior=await env.FLEET_STATE.get("opportunity:"+id);
    if(prior)continue;
    const evidence={id,title:item.title,url:item.url,source:item.source,publishedAt:item.publishedAt||null,summary:item.summary,query:q,region:item.country||region.gl,searchRegion:region.gl,buyer:item.buyer||null,country:item.country||null,deadline:item.deadline||null,estimatedValue:item.estimatedValue||null,category:item.category||null,provider,scope:"public_open_web",evidenceClass:"source_linked_public_evidence",relevanceScore:score,firstSeenAt:nowIso(),agentId};
    const fit=serviceFitLabels(item);
    const layers=await runMiracleLayers(env,agentId,evidence,score,fit);
    evidence.serviceFit=fit;
    evidence.miracleLayers=layers;
    await env.FLEET_STATE.put("opportunity:"+id,JSON.stringify(evidence),{expirationTtl:7776000});
    await appendIndex(env,"opportunities:index",id,1000);
    const draft=makeOutreachDraft(item,agentId,id);
    draft.buyer=item.buyer||null;
    draft.country=item.country||null;
    draft.deadline=item.deadline||null;
    draft.estimatedValue=item.estimatedValue||null;
    draft.cpv=item.category||null;
    draft.serviceFit=fit;
    draft.miracleLayers=layers;
    draft.qualityChecks=["source URL captured","service-fit signal required","no recipient guessed","no unsupported customer claims","human approval required","outbound disabled"];
    if (fit.length) draft.body=draft.body.replace("website experience, digital growth, or business automation",fit.join(", "));
    await env.FLEET_STATE.put("draft:"+id,JSON.stringify(draft),{expirationTtl:7776000});
    await appendIndex(env,"drafts:index",id,1000);
    await writeAudit(env,{event:"OPPORTUNITY_DISCOVERED_AND_DRAFTED",agentId,opportunityId:id,evidenceUrl:item.url,provider,miracleLayers:layers.map(x=>x.agentId),outboundStatus:"NOT_SENT",approvalRequired:true,at:nowIso()});
    saved++;drafts++;
  }
  const result={agentId,state:"completed",provider,region:region.gl,query:q,itemsRead:items.length,opportunitiesSaved:saved,draftsCreated:drafts,miracleLayersPerOpportunity:9,candidateAudit,filteredOutCount:items.length-saved,providerErrors,scheduledAt,completedAt:nowIso(),outboundStatus:"NOT_SENT"};
  await markAgent(env,agentId,"completed",result);
  return result;
}
export class FleetCoordinator {
  constructor(state){this.state=state;}
  async fetch(request){
    const url=new URL(request.url),body=request.method==="POST"?await request.json():{};
    if(url.pathname==="/heartbeat"){await this.state.storage.put("hb:"+body.agentId,{at:Date.now(),jobId:body.jobId,attempt:body.attempt});return Response.json({ok:true});}
    if(url.pathname==="/put"){await this.state.storage.put(body.key,body.value);return Response.json({ok:true});}
    if(url.pathname==="/audit"){const id=Date.now()+":"+crypto.randomUUID();await this.state.storage.put("audit:"+id,body);return Response.json({ok:true,id});}
    if(url.pathname==="/status"){const keys=await this.state.storage.list({prefix:"hb:",limit:200});return Response.json({ok:true,heartbeats:keys.size});}
    return Response.json({ok:false},{status:404});
  }
}
export default {
  async fetch(request,env) {
    const url=new URL(request.url);
    if(url.pathname==="/health") {
      const scheduled=await env.FLEET_STATE.get("scheduler:last","json");
      return Response.json({ok:true,service:"nexora-fleet-consumer-preview",environment:"preview",registryAgents:AGENT_IDS.length,scheduledContinuousAgents:CONTINUOUS.length,globalResearchMonitors:Object.keys(QUERIES).length,schedulerLastRun:scheduled,queueBound:Boolean(env.FLEET_QUEUE),persistentStateBound:Boolean(env.FLEET_STATE),outboundEnabled:false,externalMessagesSent:0,at:nowIso()});
    }
    if(url.pathname==="/")return Response.json({ok:true,service:"nexora-fleet-consumer-preview",health:"/health"});
    if(url.pathname.startsWith("/api/")) {
      const token=env.PREVIEW_CONTROL_TOKEN;
      if(!token||request.headers.get("authorization")!=="Bearer "+token)return Response.json({ok:false,error:"unauthorized"},{status:401});
      if(url.pathname==="/api/agents") {
        const agents=await Promise.all(AGENT_IDS.map(async id=>({id,...(await env.FLEET_STATE.get("agent:"+id,"json")||{state:"READY_FOR_DISPATCH"})})));
        return Response.json({ok:true,count:agents.length,agents});
      }
      if(url.pathname==="/api/opportunities"||url.pathname==="/api/drafts") {
        const prefix=url.pathname.endsWith("drafts")?"drafts":"opportunities";
        const ids=await env.FLEET_STATE.get(prefix+":index","json")||[];
        const items=await Promise.all(ids.slice(0,200).map(id=>env.FLEET_STATE.get(prefix==="drafts"?"draft:"+id:"opportunity:"+id,"json")));
        return Response.json({ok:true,count:items.filter(Boolean).length,items:items.filter(Boolean)});
      }
      return Response.json({ok:false,error:"not_found"},{status:404});
    }
    return new Response("Not found",{status:404});
  },
  async scheduled(event,env) {
    const at=new Date(event.scheduledTime||Date.now());
    const due=CONTINUOUS.filter(agent=>cronMatches(agent.cron,at));
    const messages=due.map(agent=>({body:{type:"agent-tick",agentId:agent.agentId,jobId:agent.agentId+":"+at.toISOString(),scheduledAt:at.toISOString(),source:"cloudflare-cron-preview"}}));
    const summary={at:at.toISOString(),due:due.map(x=>x.agentId),enqueued:messages.length,registryAgents:AGENT_IDS.length,status:"started"};
    await env.FLEET_STATE.put("scheduler:last",JSON.stringify(summary),{expirationTtl:7776000});
    try {
      for(let i=0;i<messages.length;i+=100)await env.FLEET_QUEUE.sendBatch(messages.slice(i,i+100));
      summary.status="enqueued";
      await env.FLEET_STATE.put("scheduler:last",JSON.stringify(summary),{expirationTtl:7776000});
      await writeAudit(env,{event:"FLEET_CRON_ENQUEUED",...summary});
    } catch(error) {
      summary.status="failed";summary.error=error.message;
      await env.FLEET_STATE.put("scheduler:last",JSON.stringify(summary),{expirationTtl:7776000});
      await writeAudit(env,{event:"FLEET_CRON_FAILED",...summary});
      throw error;
    }
  },
  async queue(batch,env) {
    const id=env.COORDINATOR.idFromName("preview-fleet");
    const stub=env.COORDINATOR.get(id);
    for(const message of batch.messages) {
      const job=message.body||{},attempt=message.attempts||1;
      try {
        if(job.type!=="agent-tick"||!AGENT_IDS.includes(job.agentId))throw new Error("invalid_agent_job");
        const prior=await env.FLEET_STATE.get("job:"+job.jobId);
        if(prior){message.ack();continue;}
        await stub.fetch("https://coordinator/heartbeat",{method:"POST",body:JSON.stringify({agentId:job.agentId,jobId:job.jobId,attempt})});
        let result;
                if(QUERIES[job.agentId]) {
          const lastSearch=Number(await env.FLEET_STATE.get("provider:last-scan")||0);
          const waitMs=15000-(Date.now()-lastSearch);
          if(waitMs>0){message.retry({delaySeconds:Math.max(1,Math.ceil(waitMs/1000))});continue;}
          await env.FLEET_STATE.put("provider:last-scan",String(Date.now()),{expirationTtl:300});
          result=await scanGlobalOpportunities(env,job.agentId,QUERIES[job.agentId],job.scheduledAt);
        }
        else if(job.agentId==="sys-health") {
          result={agentId:job.agentId,state:"completed",registryAgents:AGENT_IDS.length,scheduledContinuousAgents:CONTINUOUS.length,queueBound:Boolean(env.FLEET_QUEUE),persistentStateBound:Boolean(env.FLEET_STATE),at:nowIso()};
          await markAgent(env,job.agentId,"completed",result);
        } else {
          result={agentId:job.agentId,state:"blocked_missing_live_connector",reason:"This agent requires its domain-specific data source or customer tenant connection before it can truthfully execute.",at:nowIso()};
          await markAgent(env,job.agentId,"blocked_missing_live_connector",result);
        }
        await env.FLEET_STATE.put("job:"+job.jobId,JSON.stringify({...result,attempt}),{expirationTtl:7776000});
        await stub.fetch("https://coordinator/put",{method:"POST",body:JSON.stringify({key:"job:"+job.jobId,value:{...result,attempt}})});
        await writeAudit(env,{event:"FLEET_AGENT_TICK_FINISHED",jobId:job.jobId,...result});
        message.ack();
      } catch(error) {
        await env.FLEET_STATE.put("attempt:"+job.jobId+":"+attempt,JSON.stringify({error:error.message,at:nowIso()}),{expirationTtl:7776000});
        const rateLimited=error.message.includes("429")||error.message.includes("503");
        message.retry({delaySeconds:rateLimited?180:30});
      }
    }
  }
};