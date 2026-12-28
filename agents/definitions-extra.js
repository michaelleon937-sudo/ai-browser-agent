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

  // Creative
  { id: 'cre-logo', name: 'Logo Design Agent', type: AGENT_TYPES.ACTIVE, description: 'Logo concepts and brand mark generation', capabilities: ['creative'], continuous: false, priority: 7 },
  { id: 'cre-brand-kit', name: 'Brand Kit Agent', type: AGENT_TYPES.ACTIVE, description: 'Full brand guidelines and asset kits', capabilities: ['creative'], continuous: false, priority: 7 },
  { id: 'cre-social-pack', name: 'Social Media Pack Agent', type: AGENT_TYPES.ACTIVE, description: 'Multi-platform social graphic sets', capabilities: ['creative'], continuous: false, priority: 6 },
  { id: 'cre-presentation', name: 'Presentation Design Agent', type: AGENT_TYPES.ACTIVE, description: 'Slide decks, pitch decks, report visuals', capabilities: ['creative'], continuous: false, priority: 8 },
  { id: 'cre-video-script', name: 'Video Script & Storyboard Agent', type: AGENT_TYPES.ACTIVE, description: 'Scripts, storyboards, short-form video concepts', capabilities: ['creative'], continuous: false, priority: 6 },
  { id: 'cre-3d', name: '3D & Product Visual Agent', type: AGENT_TYPES.ACTIVE, description: '3D product mockups and visual concepts', capabilities: ['creative'], continuous: false, priority: 5 },
  { id: 'cre-print', name: 'Print Collateral Agent', type: AGENT_TYPES.ACTIVE, description: 'Flyers, posters, business cards, packaging concepts', capabilities: ['creative'], continuous: false, priority: 5 },
  { id: 'cre-ui-mock', name: 'UI Mockup Agent', type: AGENT_TYPES.ACTIVE, description: 'App and website UI mockups', capabilities: ['creative', 'website'], continuous: false, priority: 7 },
  { id: 'cre-motion', name: 'Motion Graphics Agent', type: AGENT_TYPES.ACTIVE, description: 'Motion and animation concepts for social/ads', capabilities: ['creative'], continuous: false, priority: 5 },
  { id: 'cre-packaging', name: 'Packaging Design Agent', type: AGENT_TYPES.ACTIVE, description: 'Product packaging concepts', capabilities: ['creative'], continuous: false, priority: 5 },

  // Research
  { id: 'res-competitor-deep', name: 'Deep Competitor Analysis Agent', type: AGENT_TYPES.ACTIVE, description: 'In-depth competitor teardown', capabilities: ['research'], continuous: false, priority: 7 },
  { id: 'res-customer-interview', name: 'Customer Insight Agent', type: AGENT_TYPES.ACTIVE, description: 'Synthesizes interview notes and customer language', capabilities: ['research', 'crm'], continuous: false, priority: 6 },
  { id: 'res-pricing-intel', name: 'Pricing Intelligence Agent', type: AGENT_TYPES.ACTIVE, description: 'Competitor and market pricing research', capabilities: ['research', 'sales'], continuous: false, priority: 7 },
  { id: 'res-content-gap', name: 'Content Gap Agent', type: AGENT_TYPES.ACTIVE, description: 'Finds content opportunities vs competitors', capabilities: ['research'], continuous: false, priority: 6 },
  { id: 'res-local-seo', name: 'Local SEO Agent', type: AGENT_TYPES.ACTIVE, description: 'Local search and Google Business research', capabilities: ['research', 'browser'], continuous: false, priority: 6 },
  { id: 'res-industry-report', name: 'Industry Report Agent', type: AGENT_TYPES.ACTIVE, description: 'Compiles industry overviews and trend reports', capabilities: ['research', 'creative'], continuous: false, priority: 7 },
  { id: 'res-talent', name: 'Talent & Hiring Signal Agent', type: AGENT_TYPES.ACTIVE, description: 'Hiring trends and talent market signals', capabilities: ['research'], continuous: false, priority: 4 },

  // Sales
  { id: 'sales-proposal', name: 'Proposal Writer Agent', type: AGENT_TYPES.ACTIVE, description: 'Full commercial proposals and SOWs', capabilities: ['sales'], continuous: false, priority: 8 },
  { id: 'sales-quote', name: 'Quote Generator Agent', type: AGENT_TYPES.ACTIVE, description: 'Structured quotes and package pricing', capabilities: ['sales'], continuous: false, priority: 7 },
  { id: 'sales-case-study', name: 'Case Study Agent', type: AGENT_TYPES.ACTIVE, description: 'Builds case studies from past work', capabilities: ['sales', 'creative'], continuous: false, priority: 6 },
  { id: 'sales-objection', name: 'Objection Handler Agent', type: AGENT_TYPES.ACTIVE, description: 'Prepares responses to common objections', capabilities: ['sales', 'relationship'], continuous: false, priority: 6 },
  { id: 'sales-pipeline', name: 'Pipeline Health Agent', type: AGENT_TYPES.PASSIVE, description: 'Reviews pipeline stages and suggests next actions', capabilities: ['sales', 'crm'], schedule: '0 8 * * 1-5', continuous: true, priority: 5 },
  { id: 'sales-discovery', name: 'Discovery Call Prep Agent', type: AGENT_TYPES.ACTIVE, description: 'Prepares discovery questions and briefings', capabilities: ['sales', 'crm'], continuous: false, priority: 6 },

  // CRM
  { id: 'crm-lead-score', name: 'Lead Scoring Agent', type: AGENT_TYPES.ACTIVE, description: 'Scores and prioritizes inbound leads', capabilities: ['crm', 'sales'], continuous: false, priority: 7 },
  { id: 'crm-enrich', name: 'Lead Enrichment Agent', type: AGENT_TYPES.ACTIVE, description: 'Enriches contact and company data', capabilities: ['crm', 'research'], continuous: false, priority: 6 },
  { id: 'crm-churn', name: 'Churn Risk Agent', type: AGENT_TYPES.PASSIVE, description: 'Flags clients at risk of churn', capabilities: ['crm', 'relationship'], schedule: '0 9 * * 1', continuous: true, priority: 6 },
  { id: 'crm-upsell', name: 'Upsell Opportunity Agent', type: AGENT_TYPES.PASSIVE, description: 'Identifies expansion opportunities with existing clients', capabilities: ['crm', 'sales'], schedule: '0 10 * * 2', continuous: true, priority: 5 },
  { id: 'crm-onboarding', name: 'Client Onboarding Agent', type: AGENT_TYPES.ACTIVE, description: 'Guides and tracks new client onboarding steps', capabilities: ['crm', 'relationship'], continuous: false, priority: 6 },
  { id: 'crm-nps', name: 'Satisfaction / NPS Agent', type: AGENT_TYPES.PASSIVE, description: 'Tracks satisfaction signals and follow-up prompts', capabilities: ['crm', 'relationship'], schedule: '0 11 * * 3', continuous: true, priority: 4 },

  // Website
  { id: 'web-landing', name: 'Landing Page Agent', type: AGENT_TYPES.ACTIVE, description: 'High-converting landing page generation', capabilities: ['website', 'creative'], continuous: false, priority: 7 },
  { id: 'web-seo-audit', name: 'SEO Audit Agent', type: AGENT_TYPES.ACTIVE, description: 'Technical and content SEO audits', capabilities: ['website', 'research'], continuous: false, priority: 6 },
  { id: 'web-performance', name: 'Performance Audit Agent', type: AGENT_TYPES.ACTIVE, description: 'Core Web Vitals and speed recommendations', capabilities: ['website'], continuous: false, priority: 5 },
  { id: 'web-accessibility', name: 'Accessibility Agent', type: AGENT_TYPES.ACTIVE, description: 'A11y checks and improvement suggestions', capabilities: ['website', 'qa'], continuous: false, priority: 5 },
  { id: 'web-copy', name: 'Website Copy Agent', type: AGENT_TYPES.ACTIVE, description: 'Homepage, service, about page copy', capabilities: ['website', 'creative'], continuous: false, priority: 6 },
  { id: 'web-migration', name: 'Site Migration Agent', type: AGENT_TYPES.ACTIVE, description: 'Migration checklists and cutover plans', capabilities: ['website'], continuous: false, priority: 5 },

  // QA
  { id: 'qa-visual', name: 'Visual QA Agent', type: AGENT_TYPES.ACTIVE, description: 'Visual regression and design consistency checks', capabilities: ['qa', 'creative'], continuous: false, priority: 6 },
  { id: 'qa-content', name: 'Content QA Agent', type: AGENT_TYPES.ACTIVE, description: 'Tone, accuracy, brand voice checks', capabilities: ['qa'], continuous: false, priority: 6 },
  { id: 'repair-auto', name: 'Auto-Repair Agent', type: AGENT_TYPES.ACTIVE, description: 'Bounded self-repair for website and creative projects', capabilities: ['repair', 'qa'], continuous: false, priority: 7 },

  // Industry
  { id: 'ind-agri', name: 'Agriculture Sector Agent', type: AGENT_TYPES.ACTIVE, description: 'Agri-business research, opportunities, content for Tanzania/East Africa', capabilities: ['research', 'sales'], continuous: false, priority: 6 },
  { id: 'ind-fintech', name: 'Fintech Africa Agent', type: AGENT_TYPES.ACTIVE, description: 'Fintech landscape, payments, mobile money insights', capabilities: ['research', 'sales'], continuous: false, priority: 6 },
  { id: 'ind-tourism', name: 'Tourism & Hospitality Agent', type: AGENT_TYPES.ACTIVE, description: 'Tourism marketing, packages, content for East Africa', capabilities: ['research', 'creative', 'sales'], continuous: false, priority: 5 },
  { id: 'ind-edu', name: 'Education Sector Agent', type: AGENT_TYPES.ACTIVE, description: 'EdTech and education service opportunities', capabilities: ['research', 'sales'], continuous: false, priority: 5 },
  { id: 'ind-health', name: 'Health & Wellness Agent', type: AGENT_TYPES.ACTIVE, description: 'Health services marketing and research', capabilities: ['research', 'sales'], continuous: false, priority: 5 },
  { id: 'ind-retail', name: 'Retail & E-commerce Agent', type: AGENT_TYPES.ACTIVE, description: 'Retail digital strategy and e-commerce support', capabilities: ['research', 'website', 'sales'], continuous: false, priority: 5 },
  { id: 'ind-logistics', name: 'Logistics & Supply Chain Agent', type: AGENT_TYPES.ACTIVE, description: 'Logistics and supply chain opportunities in East Africa', capabilities: ['research', 'sales'], continuous: false, priority: 5 },
  { id: 'ind-realestate', name: 'Real Estate Agent', type: AGENT_TYPES.ACTIVE, description: 'Property marketing, listings, developer support', capabilities: ['research', 'creative', 'sales'], continuous: false, priority: 6 },

  // System
  { id: 'sys-memory', name: 'Memory & Context Agent', type: AGENT_TYPES.CONTINUOUS, description: 'Maintains long-term memory, client history, preferences', capabilities: ['crm'], schedule: '0 */1 * * *', continuous: true, priority: 8 },
  { id: 'sys-cost', name: 'Cost & Usage Tracker Agent', type: AGENT_TYPES.CONTINUOUS, description: 'Tracks token/API costs across the fleet', capabilities: ['observability'], schedule: '0 * * * *', continuous: true, priority: 3 },
  { id: 'sys-health', name: 'Fleet Health Agent', type: AGENT_TYPES.CONTINUOUS, description: 'Monitors agent health, error rates, stuck runs', capabilities: ['observability'], schedule: '*/15 * * * *', continuous: true, priority: 9 },
  { id: 'sys-eval', name: 'Evaluation & Quality Agent', type: AGENT_TYPES.PASSIVE, description: 'Runs evaluation suites and quality scores on agent outputs', capabilities: ['qa'], schedule: '0 2 * * *', continuous: true, priority: 5 },
  { id: 'sys-security', name: 'Security Posture Agent', type: AGENT_TYPES.PASSIVE, description: 'Reviews allowlists, approval gates, and high-risk tool usage', capabilities: ['security'], schedule: '0 3 * * *', continuous: true, priority: 6 },
];
