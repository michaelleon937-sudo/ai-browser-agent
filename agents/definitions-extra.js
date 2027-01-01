// agents/definitions-extra.js
// Additional specialized + continuous agents — fleet scaled to 90+.

import { AGENT_TYPES } from './constants.js';

export const EXTRA_AGENTS = [
  // Continuous monitors
  { id: 'mon-google-alerts', name: 'Google Alerts Style Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Keyword-based web change monitoring', capabilities: ['research'], schedule: '0 */1 * * *', continuous: true, priority: 4 },
  { id: 'mon-twitter-x', name: 'X/Twitter Signal Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Tracks relevant conversations and mentions on X', capabilities: ['research'], schedule: '*/20 * * * *', continuous: true, priority: 4 },
  { id: 'mon-linkedin-signals', name: 'LinkedIn Signals Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Job changes, company updates, content signals', capabilities: ['research', 'crm'], schedule: '0 */3 * * *', continuous: true, priority: 4 },
  { id: 'mon-funding', name: 'Funding & Investment Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Startup funding, VC news, investment rounds', capabilities: ['research', 'sales'], schedule: '0 */6 * * *', continuous: true, priority: 5 },
  { id: 'mon-tenders-tz', name: 'Tanzania Tenders Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Public tenders and RFPs in Tanzania / East Africa', capabilities: ['research', 'sales'], schedule: '0 6,12,18 * * *', continuous: true, priority: 7 },
  { id: 'mon-tenders-ke', name: 'Kenya Tenders Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Public tenders and RFPs in Kenya', capabilities: ['research', 'sales'], schedule: '0 7,13,19 * * *', continuous: true, priority: 6 },
  { id: 'mon-tenders-ug', name: 'Uganda Tenders Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Public tenders and RFPs in Uganda', capabilities: ['research', 'sales'], schedule: '0 8,14,20 * * *', continuous: true, priority: 5 },
  { id: 'mon-crypto-web3', name: 'Web3 & Crypto News Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Blockchain, AI+crypto, relevant protocol news', capabilities: ['research'], schedule: '*/30 * * * *', continuous: true, priority: 3 },
  { id: 'mon-ai-tools', name: 'AI Tools Landscape Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'New AI tools, models, agent frameworks, pricing changes', capabilities: ['research'], schedule: '0 */2 * * *', continuous: true, priority: 5 },
  { id: 'mon-cloudflare', name: 'Cloudflare Ecosystem Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Workers, AI, browser rendering, Durable Objects updates', capabilities: ['research'], schedule: '0 */6 * * *', continuous: true, priority: 4 },
  { id: 'mon-github-trends', name: 'GitHub Trends Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Trending repos, AI agent frameworks, open source signals', capabilities: ['research'], schedule: '0 */4 * * *', continuous: true, priority: 4 },
  { id: 'mon-regulatory', name: 'Regulatory & Policy Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Policy and regulatory changes affecting clients', capabilities: ['research'], schedule: '0 7 * * *', continuous: true, priority: 5 },

  // Growth & Operations discovery specialists — public buyer-intent monitoring only.
  { id: 'ops-sop', name: 'SOP & Process Documentation Demand Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Finds public buyer demand for SOP development and business process documentation', capabilities: ['research', 'sales'], schedule: '25 2 * * *', continuous: true, priority: 7 },
  { id: 'ops-dashboard', name: 'Business Dashboard Demand Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Finds businesses seeking dashboards, reporting automation and sales performance analytics', capabilities: ['research', 'sales'], schedule: '45 3 * * *', continuous: true, priority: 7 },
  { id: 'ops-crm-automation', name: 'CRM Automation Demand Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Finds public demand for CRM setup, lead qualification and customer management automation', capabilities: ['research', 'sales'], schedule: '25 4 * * *', continuous: true, priority: 7 },
  { id: 'ops-knowledge', name: 'Internal Knowledge Assistant Demand Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Finds organizations seeking internal knowledge bases, employee assistants and SOP search', capabilities: ['research', 'sales'], schedule: '35 5 * * *', continuous: true, priority: 6 },
  { id: 'ops-quotations', name: 'Invoice & Quotation Automation Demand Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Finds businesses seeking invoice, quotation and proposal document automation', capabilities: ['research', 'sales'], schedule: '25 8 * * *', continuous: true, priority: 6 },
  { id: 'ops-booking-automation', name: 'Booking Automation Demand Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Finds businesses seeking appointment, booking and scheduling automation', capabilities: ['research', 'sales'], schedule: '05 11 * * *', continuous: true, priority: 6 },
  { id: 'ops-workflow-automation', name: 'Business Workflow Automation Demand Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Finds buyers seeking workflow automation, process improvement and digital transformation', capabilities: ['research', 'sales'], schedule: '20 13 * * *', continuous: true, priority: 7 },
  { id: 'growth-local-seo', name: 'Local SEO Demand Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Finds local businesses seeking local SEO and Google Business Profile optimization', capabilities: ['research', 'sales'], schedule: '55 14 * * *', continuous: true, priority: 7 },
  { id: 'growth-reputation', name: 'Reputation Management Demand Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Finds organizations seeking review management, reputation monitoring and feedback analysis', capabilities: ['research', 'sales'], schedule: '25 16 * * *', continuous: true, priority: 6 },
  { id: 'growth-ecommerce', name: 'E-commerce Growth Demand Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Finds merchants seeking e-commerce optimization, catalogue systems and conversion improvement', capabilities: ['research', 'sales'], schedule: '05 18 * * *', continuous: true, priority: 6 },
  { id: 'growth-market-research', name: 'Market Research Demand Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Finds organizations seeking market, consumer and industry research', capabilities: ['research', 'sales'], schedule: '05 20 * * *', continuous: true, priority: 7 },
  { id: 'growth-competitor-intel', name: 'Competitor Intelligence Demand Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Finds buyers seeking competitor analysis, pricing research and market intelligence', capabilities: ['research', 'sales'], schedule: '05 22 * * *', continuous: true, priority: 7 },
  { id: 'growth-social-analytics', name: 'Social Performance Analytics Demand Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Finds businesses seeking social media performance and campaign analytics, not content production', capabilities: ['research', 'sales'], schedule: '05 23 * * *', continuous: true, priority: 5 },

  // Research
  { id: 'res-competitor-deep', name: 'Deep Competitor Analysis Agent', type: AGENT_TYPES.ACTIVE, description: 'In-depth competitor teardown', capabilities: ['research'], continuous: false, priority: 7 },
  { id: 'res-customer-interview', name: 'Customer Insight Agent', type: AGENT_TYPES.ACTIVE, description: 'Synthesizes interview notes and customer language', capabilities: ['research', 'crm'], continuous: false, priority: 6 },
  { id: 'res-pricing-intel', name: 'Pricing Intelligence Agent', type: AGENT_TYPES.ACTIVE, description: 'Competitor and market pricing research', capabilities: ['research', 'sales'], continuous: false, priority: 7 },
  { id: 'res-content-gap', name: 'Content Gap Agent', type: AGENT_TYPES.ACTIVE, description: 'Finds content opportunities vs competitors', capabilities: ['research'], continuous: false, priority: 6 },
  { id: 'res-local-seo', name: 'Local SEO Agent', type: AGENT_TYPES.ACTIVE, description: 'Local search and Google Business research', capabilities: ['research', 'browser'], continuous: false, priority: 6 },
  { id: 'res-industry-report', name: 'Industry Report Agent', type: AGENT_TYPES.ACTIVE, description: 'Compiles industry overviews and trend reports', capabilities: ['research'], continuous: false, priority: 7 },
  { id: 'res-talent', name: 'Talent & Hiring Signal Agent', type: AGENT_TYPES.ACTIVE, description: 'Hiring trends and talent market signals', capabilities: ['research'], continuous: false, priority: 4 },

  // Sales
  { id: 'sales-proposal', name: 'Proposal Writer Agent', type: AGENT_TYPES.ACTIVE, description: 'Full commercial proposals and SOWs', capabilities: ['sales'], continuous: false, priority: 8 },
  { id: 'sales-quote', name: 'Quote Generator Agent', type: AGENT_TYPES.ACTIVE, description: 'Structured quotes and package pricing', capabilities: ['sales'], continuous: false, priority: 7 },
  { id: 'sales-case-study', name: 'Case Study Agent', type: AGENT_TYPES.ACTIVE, description: 'Builds case studies from past work', capabilities: ['sales', 'research'], continuous: false, priority: 6 },
  { id: 'sales-objection', name: 'Objection Handler Agent', type: AGENT_TYPES.ACTIVE, description: 'Prepares responses to common objections', capabilities: ['sales', 'relationship'], continuous: false, priority: 6 },
  { id: 'sales-pipeline', name: 'Pipeline Health Agent', type: AGENT_TYPES.PASSIVE, description: 'Reviews pipeline stages and suggests next actions', capabilities: ['sales', 'crm'], schedule: '0 8 * * 1-5', continuous: true, priority: 5 },
  { id: 'sales-discovery', name: 'Discovery Call Prep Agent', type: AGENT_TYPES.ACTIVE, description: 'Prepares discovery questions and briefings', capabilities: ['sales', 'crm'], continuous: false, priority: 6 },

  // CRM
  { id: 'crm-lead-score', name: 'Lead Scoring Agent', type: AGENT_TYPES.ACTIVE, description: 'Scores and prioritizes inbound leads', capabilities: ['crm', 'sales'], continuous: false, priority: 7 },
  { id: 'crm-enrich', name: 'Lead Enrichment Agent', type: AGENT_TYPES.ACTIVE, description: 'Enriches contact and company data', capabilities: ['crm', 'research'], continuous: false, priority: 6 },
  { id: 'crm-churn', name: 'Customer Retention Demand Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Finds public buyer signals for customer retention, feedback analysis and reputation services', capabilities: ['research', 'sales'], schedule: '15 8 * * *', continuous: true, priority: 6 },
  { id: 'crm-upsell', name: 'Customer Growth & CRM Demand Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Finds businesses seeking CRM automation, lead qualification and customer management', capabilities: ['research', 'sales'], schedule: '35 9 * * *', continuous: true, priority: 6 },
  { id: 'crm-onboarding', name: 'Client Onboarding Automation Demand Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Finds buyer requests for appointment, booking, onboarding and customer support automation', capabilities: ['research', 'sales'], schedule: '10 11 * * *', continuous: true, priority: 6 },
  { id: 'crm-nps', name: 'Customer Feedback & Reputation Demand Monitor', type: AGENT_TYPES.CONTINUOUS, description: 'Finds demand for customer feedback analysis, reputation and review management', capabilities: ['research', 'sales'], schedule: '45 12 * * *', continuous: true, priority: 5 },

  // Website
  { id: 'web-landing', name: 'Landing Page Agent', type: AGENT_TYPES.ACTIVE, description: 'High-converting landing page generation', capabilities: ['website', 'sales'], continuous: false, priority: 7 },
  { id: 'web-seo-audit', name: 'SEO Audit Agent', type: AGENT_TYPES.ACTIVE, description: 'Technical and content SEO audits', capabilities: ['website', 'research'], continuous: false, priority: 6 },
  { id: 'web-performance', name: 'Performance Audit Agent', type: AGENT_TYPES.ACTIVE, description: 'Core Web Vitals and speed recommendations', capabilities: ['website'], continuous: false, priority: 5 },
  { id: 'web-accessibility', name: 'Accessibility Agent', type: AGENT_TYPES.ACTIVE, description: 'A11y checks and improvement suggestions', capabilities: ['website', 'qa'], continuous: false, priority: 5 },
  { id: 'web-copy', name: 'Website Copy Agent', type: AGENT_TYPES.ACTIVE, description: 'Homepage, service, about page copy', capabilities: ['website', 'sales'], continuous: false, priority: 6 },
  { id: 'web-migration', name: 'Site Migration Agent', type: AGENT_TYPES.ACTIVE, description: 'Migration checklists and cutover plans', capabilities: ['website'], continuous: false, priority: 5 },

  // QA
  { id: 'qa-visual', name: 'Visual QA Agent', type: AGENT_TYPES.ACTIVE, description: 'Visual regression and design consistency checks', capabilities: ['qa', 'website'], continuous: false, priority: 6 },
  { id: 'qa-content', name: 'Content QA Agent', type: AGENT_TYPES.ACTIVE, description: 'Tone, accuracy, brand voice checks', capabilities: ['qa'], continuous: false, priority: 6 },
  { id: 'repair-auto', name: 'Auto-Repair Agent', type: AGENT_TYPES.ACTIVE, description: 'Bounded self-repair for website projects', capabilities: ['repair', 'qa'], continuous: false, priority: 7 },

  // Industry
  { id: 'ind-agri', name: 'Agriculture Sector Agent', type: AGENT_TYPES.ACTIVE, description: 'Agri-business research, opportunities, content for Tanzania/East Africa', capabilities: ['research', 'sales'], continuous: false, priority: 6 },
  { id: 'ind-fintech', name: 'Fintech Africa Agent', type: AGENT_TYPES.ACTIVE, description: 'Fintech landscape, payments, mobile money insights', capabilities: ['research', 'sales'], continuous: false, priority: 6 },
  { id: 'ind-tourism', name: 'Tourism & Hospitality Agent', type: AGENT_TYPES.ACTIVE, description: 'Tourism marketing, packages, content for East Africa', capabilities: ['research', 'sales'], continuous: false, priority: 5 },
  { id: 'ind-edu', name: 'Education Sector Agent', type: AGENT_TYPES.ACTIVE, description: 'EdTech and education service opportunities', capabilities: ['research', 'sales'], continuous: false, priority: 5 },
  { id: 'ind-health', name: 'Health & Wellness Agent', type: AGENT_TYPES.ACTIVE, description: 'Health services marketing and research', capabilities: ['research', 'sales'], continuous: false, priority: 5 },
  { id: 'ind-retail', name: 'Retail & E-commerce Agent', type: AGENT_TYPES.ACTIVE, description: 'Retail digital strategy and e-commerce support', capabilities: ['research', 'website', 'sales'], continuous: false, priority: 5 },
  { id: 'ind-logistics', name: 'Logistics & Supply Chain Agent', type: AGENT_TYPES.ACTIVE, description: 'Logistics and supply chain opportunities in East Africa', capabilities: ['research', 'sales'], continuous: false, priority: 5 },
  { id: 'ind-realestate', name: 'Real Estate Agent', type: AGENT_TYPES.ACTIVE, description: 'Property marketing, listings, developer support', capabilities: ['research', 'sales'], continuous: false, priority: 6 },

  // System
  { id: 'sys-memory', name: 'Memory & Context Agent', type: AGENT_TYPES.CONTINUOUS, description: 'Maintains long-term memory, client history, preferences', capabilities: ['crm'], schedule: '0 */1 * * *', continuous: true, priority: 8 },
  { id: 'sys-cost', name: 'Cost & Usage Tracker Agent', type: AGENT_TYPES.CONTINUOUS, description: 'Tracks token/API costs across the fleet', capabilities: ['observability'], schedule: '0 * * * *', continuous: true, priority: 3 },
  { id: 'sys-health', name: 'Fleet Health Agent', type: AGENT_TYPES.CONTINUOUS, description: 'Monitors agent health, error rates, stuck runs', capabilities: ['observability'], schedule: '*/15 * * * *', continuous: true, priority: 9 },
  { id: 'sys-eval', name: 'Evaluation & Quality Agent', type: AGENT_TYPES.PASSIVE, description: 'Runs evaluation suites and quality scores on agent outputs', capabilities: ['qa'], schedule: '0 2 * * *', continuous: true, priority: 5 },
  { id: 'sys-security', name: 'Security Posture Agent', type: AGENT_TYPES.PASSIVE, description: 'Reviews allowlists, approval gates, and high-risk tool usage', capabilities: ['security'], schedule: '0 3 * * *', continuous: true, priority: 6 },
];
