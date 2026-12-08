// agent/ai/index.js
// AI provider abstraction. The agent calls one provider at a time; this module
// selects the configured provider and exposes a uniform nextAction() contract
// plus the ACTION_TOOLS schema used by every provider.

import { config } from '../../config/index.js';
import { cloudflareProvider } from './cloudflare.js';
import { openaiCompatibleProvider } from './openai-compatible.js';
import { stubProvider } from './stub.js';

const KNOWN_TOOLS = new Set([
  'browser_navigate',
  'browser_snapshot',
  'browser_click',
  'browser_hover',
  'browser_type',
  'browser_fill',
  'browser_select_option',
  'browser_press',
  'browser_upload_file',
  'browser_drag',
  'browser_evaluate',
  'browser_get_text',
  'browser_get_page_info',
  'browser_screenshot',
  'browser_tabs',
  'browser_new_tab',
  'browser_close_tab',
  'browser_wait_for',
  'browser_wait_for_text',
  'browser_wait_ms',
  'request_human_approval',
  'task_complete',
  'task_fail',
  'web_search',
  'generate_website',
  'analyze_prospect_page',
  'save_prospect',
  'analyze_opportunity',
  'save_opportunity',
  'create_sample',
  'save_sample',
  'generate_proposal',
  'save_proposal',
  'prepare_outreach',
  'supervisor_get_capabilities',
  'supervisor_execute_objective',
  'workspace_list_files',
  'workspace_read_file',
  'workspace_write_file',
  'workspace_search',
  'workspace_run_check',
]);

export function isKnownTool(name) {
  return KNOWN_TOOLS.has(name);
}

export const ACTION_TOOLS = [
  {
    type: 'function',
    name: 'browser_navigate',
    description: 'Navigate the browser to a fully-qualified http(s) URL.',
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Fully-qualified http(s) URL.' },
        waitUntil: { type: 'string', description: 'Optional wait condition (load, domcontentloaded, networkidle).' },
      },
      required: ['url'],
    },
  },
  {
    type: 'function',
    name: 'browser_snapshot',
    description: 'Capture the accessibility tree of the current page (element refs for click/type).',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function',
    name: 'browser_click',
    description: 'Click an element by its ref (e.g. e12) or CSS selector.',
    parameters: {
      type: 'object',
      properties: {
        target: { type: 'string', description: 'Element ref or CSS selector.' },
      },
      required: ['target'],
    },
  },
  {
    type: 'function',
    name: 'browser_hover',
    description: 'Hover over an element.',
    parameters: {
      type: 'object',
      properties: {
        target: { type: 'string' },
      },
      required: ['target'],
    },
  },
  {
    type: 'function',
    name: 'browser_type',
    description: 'Type text into an element (appends).',
    parameters: {
      type: 'object',
      properties: {
        target: { type: 'string' },
        text: { type: 'string' },
      },
      required: ['target', 'text'],
    },
  },
  {
    type: 'function',
    name: 'browser_fill',
    description: 'Clear and fill an input with a value.',
    parameters: {
      type: 'object',
      properties: {
        target: { type: 'string' },
        value: { type: 'string' },
      },
      required: ['target', 'value'],
    },
  },
  {
    type: 'function',
    name: 'browser_select_option',
    description: 'Select an option in a <select> element.',
    parameters: {
      type: 'object',
      properties: {
        target: { type: 'string' },
        value: { type: 'string' },
      },
      required: ['target', 'value'],
    },
  },
  {
    type: 'function',
    name: 'browser_press',
    description: 'Press a keyboard key (e.g. Enter, Tab, Escape).',
    parameters: {
      type: 'object',
      properties: {
        key: { type: 'string' },
      },
      required: ['key'],
    },
  },
  {
    type: 'function',
    name: 'browser_upload_file',
    description: 'Upload file(s) to a file input.',
    parameters: {
      type: 'object',
      properties: {
        target: { type: 'string' },
        paths: { type: 'array', items: { type: 'string' } },
      },
      required: ['target', 'paths'],
    },
  },
  {
    type: 'function',
    name: 'browser_drag',
    description: 'Drag from one element to another.',
    parameters: {
      type: 'object',
      properties: {
        startTarget: { type: 'string' },
        endTarget: { type: 'string' },
      },
      required: ['startTarget', 'endTarget'],
    },
  },
  {
    type: 'function',
    name: 'browser_evaluate',
    description: 'Evaluate a JavaScript expression in the page context.',
    parameters: {
      type: 'object',
      properties: {
        fn: { type: 'string', description: 'JS expression or function body.' },
      },
      required: ['fn'],
    },
  },
  {
    type: 'function',
    name: 'browser_get_text',
    description: 'Get the text content of an element.',
    parameters: {
      type: 'object',
      properties: {
        target: { type: 'string' },
      },
      required: ['target'],
    },
  },
  {
    type: 'function',
    name: 'browser_get_page_info',
    description: 'Get URL, title, and a short visible-text preview of the current page.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function',
    name: 'browser_screenshot',
    description: 'Take a screenshot of the current page.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function',
    name: 'browser_tabs',
    description: 'List open browser tabs.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function',
    name: 'browser_new_tab',
    description: 'Open a new tab, optionally at a URL.',
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string' },
      },
    },
  },
  {
    type: 'function',
    name: 'browser_close_tab',
    description: 'Close a tab by index.',
    parameters: {
      type: 'object',
      properties: {
        index: { type: 'number' },
      },
    },
  },
  {
    type: 'function',
    name: 'browser_wait_for',
    description: 'Wait for an element to appear.',
    parameters: {
      type: 'object',
      properties: {
        target: { type: 'string' },
      },
      required: ['target'],
    },
  },
  {
    type: 'function',
    name: 'browser_wait_for_text',
    description: 'Wait for text to appear on the page.',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string' },
      },
      required: ['text'],
    },
  },
  {
    type: 'function',
    name: 'browser_wait_ms',
    description: 'Wait a fixed number of milliseconds.',
    parameters: {
      type: 'object',
      properties: {
        ms: { type: 'number' },
      },
      required: ['ms'],
    },
  },
  {
    type: 'function',
    name: 'request_human_approval',
    description: 'Pause and request human approval before a sensitive action.',
    parameters: {
      type: 'object',
      properties: {
        reason: { type: 'string' },
      },
    },
  },
  {
    type: 'function',
    name: 'task_complete',
    description: 'Mark the goal as successfully completed.',
    parameters: {
      type: 'object',
      properties: {
        result: { type: 'string', description: 'Short summary of the outcome.' },
      },
    },
  },
  {
    type: 'function',
    name: 'task_fail',
    description: 'Mark the goal as failed with a clear reason.',
    parameters: {
      type: 'object',
      properties: {
        reason: { type: 'string' },
      },
      required: ['reason'],
    },
  },
  {
    type: 'function',
    name: 'web_search',
    description: 'Search the public web via the configured legitimate search API (Tavily). Returns real result titles, URLs, and snippets. Use this for discovery/prospecting instead of navigating to Google/Bing/DuckDuckGo search pages. Then browser_navigate to a real candidate URL from the results. Never invent domains or prospects.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query string.' },
        maxResults: { type: 'number', description: 'Optional max results (1-10, default 5).' },
      },
      required: ['query'],
    },
  },
  {
    type: 'function',
    name: 'generate_website',
    description: 'Generates a speculative real-estate website sample/concept (static HTML/CSS/JS) from structured input. This does NOT publish, deploy, or send the website to anyone — it only creates a local sample the human can review. Do not invent facts (testimonials, awards, stats, property details) that were not provided; use placeholders instead. The returned previewPath is a RELATIVE path for a human to open in the dashboard later — do not call browser_navigate on it or on any guessed hostname for it.',
    parameters: {
      type: 'object',
      properties: {
        prospectName: { type: 'string', description: 'Name of the prospect business.' },
        location: { type: 'string' },
        websiteGoal: { type: 'string' },
        brandStyle: { type: 'string' },
        primaryColor: { type: 'string' },
        secondaryColor: { type: 'string' },
        sections: { type: 'array', items: { type: 'string' } },
        services: { type: 'array', items: { type: 'string' } },
        propertyListings: { type: 'array', items: { type: 'object' } },
        contactInformation: { type: 'object' },
        callToAction: { type: 'string' },
        businessType: { type: 'string' },
      },
      required: ['prospectName'],
    },
  },
  {
    type: 'function',
    name: 'analyze_prospect_page',
    description: 'Analyzes public page text/HTML for real-estate prospect signals. Does not contact anyone.',
    parameters: {
      type: 'object',
      properties: {
        pageText: { type: 'string' },
        pageUrl: { type: 'string' },
        pageTitle: { type: 'string' },
      },
    },
  },
  {
    type: 'function',
    name: 'save_prospect',
    description: 'Saves a real-estate business as a prospect for potential outreach, using only public information already gathered (e.g. from analyze_prospect_page). Does NOT contact the prospect, submit anything, or publish anything — it only records the prospect locally for human review.',
    parameters: {
      type: 'object',
      properties: {
        businessName: { type: 'string' },
        websiteUrl: { type: 'string' },
        location: { type: 'string' },
        contactEmail: { type: 'string' },
        contactPhone: { type: 'string' },
        socialProfiles: { type: 'object' },
        serviceGaps: { type: 'array', items: { type: 'string' } },
        sourceUrl: { type: 'string' },
        notes: { type: 'string' },
        source: { type: 'string' },
      },
      required: ['businessName'],
    },
  },
  {
    type: 'function',
    name: 'analyze_opportunity',
    description: 'Runs deterministic opportunity-intelligence analysis for a saved prospect (by prospectId), scoring genuine service gaps across website, social, visual marketing, video, 3D, lead-generation, and automation. Returns a score, priority, recommended services, and a recommended sample type. Does not save anything — call save_opportunity afterward to persist the result.',
    parameters: {
      type: 'object',
      properties: {
        prospectId: { type: 'string', description: 'ID of a previously saved prospect (from save_prospect).' },
        propertyListingsCount: { type: 'number' },
        hasPromoVideo: { type: 'boolean' },
        has3DVisualization: { type: 'boolean' },
        mobileFriendly: { type: 'boolean' },
      },
      required: ['prospectId'],
    },
  },
  {
    type: 'function',
    name: 'save_opportunity',
    description: 'Saves a validated opportunity-intelligence result (from analyze_opportunity) to SQLite, linked to its prospect. Does not contact anyone, submit anything, or publish anything — it only records the analysis locally for human review. If this is the last step your goal requires, call task_complete immediately after this succeeds — do not keep browsing.',
    parameters: {
      type: 'object',
      properties: {
        prospectId: { type: 'string' },
        score: { type: 'number' },
        priority: { type: 'string' },
        opportunityType: { type: 'string' },
        summary: { type: 'string' },
        identifiedProblems: { type: 'array', items: { type: 'string' } },
        recommendedServices: { type: 'array', items: { type: 'string' } },
        recommendedActions: { type: 'array', items: { type: 'string' } },
        recommendedSampleType: { type: 'string' },
        recommendedSampleReason: { type: 'string' },
        estimatedValue: { type: 'string' },
        confidence: { type: 'number' },
      },
      required: ['prospectId'],
    },
  },
  {
    type: 'function',
    name: 'create_sample',
    description: 'Local-only operation; may create local website artifact files, but performs no external communication. Produces a speculative sample for a saved opportunity. For sampleType "website", delegates to the existing generate_website tool (real static files are written locally). For every other sampleType, produces a structured text concept brief only — never a rendered image, video, or 3D asset. Never contacts anyone, never publishes anything, never fabricates testimonials/results/client relationships. Does not persist anything — call save_sample afterward with the exact output of this call.',
    parameters: {
      type: 'object',
      properties: {
        opportunityId: { type: 'string' },
        sampleType: { type: 'string', enum: ['website', 'property-ad', 'social-media', 'promotional-video', '3d-visualization', 'brand-design', 'automation-demo'] },
        notes: { type: 'string' },
      },
      required: ['opportunityId', 'sampleType'],
    },
  },
  {
    type: 'function',
    name: 'save_sample',
    description: 'Persists the exact output of the immediately preceding create_sample call for this opportunity. Pass websiteSampleId/previewPath/content verbatim from that create_sample result — do not invent or reuse a value from a different opportunity/sample; mismatched ownership is rejected. Does not contact anyone or publish anything. On success, the opportunity moves to SAMPLE_CREATED.',
    parameters: {
      type: 'object',
      properties: {
        opportunityId: { type: 'string' },
        sampleType: { type: 'string' },
        contentKind: { type: 'string', enum: ['SPECULATIVE_SAMPLE', 'CONCEPT_BRIEF'] },
        content: { type: 'object' },
        websiteSampleId: { type: 'string' },
        previewPath: { type: 'string' },
      },
      required: ['opportunityId', 'sampleType', 'contentKind'],
    },
  },
  {
    type: 'function',
    name: 'generate_proposal',
    description: 'Deterministically drafts a proposal from a saved opportunity and sample — no AI call, no invented facts, no pricing. Preserves the confirmed/likely/possible evidence label from the opportunity verbatim. Does not persist anything — call save_proposal afterward.',
    parameters: {
      type: 'object',
      properties: {
        opportunityId: { type: 'string' },
        sampleId: { type: 'string' },
      },
      required: ['opportunityId', 'sampleId'],
    },
  },
  {
    type: 'function',
    name: 'save_proposal',
    description: 'Persists a proposal draft (from generate_proposal). On success, proposal.status = READY and the opportunity moves to AWAITING_APPROVAL — this is a hard terminal boundary for Phase 4. Call task_complete immediately after this succeeds; no further browsing, contacting, submitting, or publishing is available in this phase.',
    parameters: {
      type: 'object',
      properties: {
        opportunityId: { type: 'string' },
        sampleId: { type: 'string' },
        pitch: { type: 'string' },
        serviceRecommendation: { type: 'string' },
        valueProposition: { type: 'string' },
        suggestedPackage: { type: 'string' },
        callToAction: { type: 'string' },
        assumptions: { type: 'array', items: { type: 'string' } },
      },
      required: ['opportunityId', 'sampleId', 'pitch'],
    },
  },
  {
    type: 'function',
    name: 'prepare_outreach',
    description: 'Phase 5A: Creates a local outreach EMAIL draft from a READY proposal and the prospect\'s verified public contact email. Does NOT send email, submit forms, contact anyone, or set CONTACTED. Fails if no verified public email is stored on the prospect. Never invents recipient addresses.',
    parameters: {
      type: 'object',
      properties: {
        opportunityId: { type: 'string', description: 'ID of the opportunity (must be AWAITING_APPROVAL or ready for outreach prep).' },
        proposalId: { type: 'string', description: 'ID of a READY proposal for that opportunity.' },
        channel: { type: 'string', description: 'Outreach channel. Phase 5A supports only "email".' },
      },
      required: ['opportunityId', 'proposalId'],
    },
  },


  {
    type: 'function',
    name: 'supervisor_get_capabilities',
    description: 'Read-only discovery of the actual registered specialist catalog, allowed tool names, concurrency limits and per-tool approval requirements. Call this before composing a supervisor plan; never invent tool names.',
    parameters: { type: 'object', properties: {}, required: [] },
  },
  {
    type: 'function',
    name: 'supervisor_execute_objective',
    description: 'Use supervisor_get_capabilities to discover registered specialist ids, tools and argument contracts, then execute an explicit dependency-aware plan. This action requires human approval. A single objective approval does NOT approve every specialist action: gated steps pause independently. Resume the same task with resume=true and explicitly list only the step IDs the human approved in approvedStepIds. Repository changes must use repair/* branches, pull requests are draft-only, and production deploy/merge/payment/email-send actions are forbidden.',
    parameters: {
      type: 'object',
      properties: {
        objective: { type: 'string', description: 'The concrete outcome the plan must deliver.' },
        plan: {
          type: 'object',
          description: 'Proposed plan. Include steps with unique id, registered tool name, args object, and dependsOn array of step ids.',
          properties: {
            steps: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  tool: { type: 'string' },
                  args: { type: 'object' },
                  dependsOn: { type: 'array', items: { type: 'string' } },
                },
                required: ['id', 'tool'],
              },
            },
          },
          required: ['steps'],
        },
        maxSteps: { type: 'number', description: 'Optional bounded maximum number of objective steps.' },
        maxConcurrency: { type: 'number', description: 'Optional bounded parallelism.' },
        maxRetries: { type: 'number', description: 'Optional bounded retry count.' },
        approvedStepIds: { type: 'array', items: { type: 'string' }, description: 'Only for resume=true, and only step IDs explicitly approved by a human. Never populate automatically.' },
        resume: { type: 'boolean', description: 'Resume the same durable objective task after an approval pause; requires the existing task context and omits a new plan.' },
      },
      required: ['objective'],
    },
  },
  {
    type: 'function',
    name: 'workspace_list_files',
    description: 'List files in the current tenant private engineering workspace. Secrets, symlinks, dependency folders and build outputs are excluded.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Relative directory path; defaults to the workspace root.' },
        limit: { type: 'integer', minimum: 1, maximum: 200 },
        depth: { type: 'integer', minimum: 1, maximum: 6 },
      },
    },
  },
  {
    type: 'function',
    name: 'workspace_read_file',
    description: 'Read a text file from the current tenant workspace. Absolute paths, traversal, secrets, symlinks and oversized files are rejected.',
    parameters: {
      type: 'object',
      properties: { path: { type: 'string', maxLength: 512 } },
      required: ['path'],
    },
  },
  {
    type: 'function',
    name: 'workspace_write_file',
    description: 'Create or replace a file in the current tenant workspace. Requires explicit human approval; paths are tenant-scoped and files are size-limited.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', maxLength: 512 },
        content: { type: 'string', maxLength: 262144 },
      },
      required: ['path', 'content'],
    },
  },
  {
    type: 'function',
    name: 'workspace_search',
    description: 'Search text files in the current tenant workspace. Secret files, symlinks, dependencies and build outputs are excluded.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', minLength: 1, maxLength: 200 },
        path: { type: 'string', maxLength: 512 },
        limit: { type: 'integer', minimum: 1, maximum: 50 },
      },
      required: ['query'],
    },
  },
  {
    type: 'function',
    name: 'workspace_run_check',
    description: 'Run a bounded workspace check: syntax, git-diff, unit, integration or full. Requires human approval. Test suites run only in an explicitly enabled Docker sandbox with --network=none, read-only container root, dropped capabilities and a preloaded image; arbitrary shell commands are not accepted.',
    parameters: {
      type: 'object',
      properties: {
        check: { type: 'string', enum: ['syntax', 'git-diff', 'unit', 'integration', 'full'] },
        file: { type: 'string', maxLength: 512, description: 'Required only for syntax checks.' },
      },
      required: ['check'],
    },
  }

];

export function getProvider() {
  const name = String(config.ai?.provider || '').trim().toLowerCase();
  if (!name) throw new Error('AI_PROVIDER must be explicitly configured; refusing an implicit stub fallback');
  if (name === 'cloudflare') {
    if (!config.ai.cloudflare.accountId || !config.ai.cloudflare.apiToken) {
      throw new Error('Cloudflare AI requires CF_ACCOUNT_ID and CF_API_TOKEN; configure a real AI provider before running tasks');
    }
    return cloudflareProvider({ config });
  }
  if (name === 'openai' || name === 'openai-compatible') {
    if (!config.ai.openai.apiKey) {
      throw new Error('OpenAI-compatible AI requires OPENAI_API_KEY; configure a real AI provider before running tasks');
    }
    return openaiCompatibleProvider({ config });
  }
  if (name === 'stub') {
    const env = String(config.env || 'production').toLowerCase();
    const allowed = env === 'test' || (env !== 'production' && process.env.AI_ALLOW_STUB === 'true');
    if (!allowed) {
      throw new Error('AI_PROVIDER=stub is disabled outside test mode unless AI_ALLOW_STUB=true is set in a non-production environment');
    }
    return stubProvider();
  }
  throw new Error('Unsupported AI provider: ' + name);
}

const SENSITIVE_TOOLS = new Set([
  'browser_upload_file',
  'browser_drag',
  'browser_evaluate',
  'request_human_approval',
  'supervisor_execute_objective',
  'workspace_write_file',
  'workspace_run_check',
]);
const HIGH_IMPACT_ACTION = /\b(?:send|submit|publish|post|share|buy|purchase|checkout|pay|payment|transfer|delete|remove|cancel|confirm|book|reserve|place order|invite|approve|merge|deploy|save|update|apply|upload|create|add|subscribe|unsubscribe)\b/i;
const HIGH_IMPACT_PAGE = /\b(?:checkout|payment|payment method|payment details|card number|credit card|debit card|pay now|billing|invoice|bank|wallet|subscription|money transfer|delete account|cancel subscription|place order)\b/i;

export function isSensitive(tool, args = {}, observation = null) {
  // Hard safety boundaries remain active even when optional approvals are disabled.
  if (SENSITIVE_TOOLS.has(tool)) return true;

  const elements = Array.isArray(observation?.elements) ? observation.elements : [];
  const target = String(args?.target || '').trim();
  const selected = elements.find((element) => element?.ref === target);
  const elementText = elements.flatMap((element) => [element?.name, element?.role, element?.type, element?.ariaLabel, element?.text, element?.label, element?.value, element?.placeholder]).filter(Boolean).join(' ');
  const targetText = [target, selected?.name, selected?.role, selected?.type, selected?.ariaLabel, selected?.text, selected?.label, selected?.value, selected?.placeholder].filter(Boolean).join(' ');
  const pageText = [observation?.url, observation?.title, observation?.visibleText, observation?.textPreview, elementText]
    .filter(Boolean).join(' ');

  if (tool === 'browser_type' || tool === 'browser_fill') {
    const text = String(args?.text || args?.value || '');
    const digits = text.replace(/\D/g, '');
    if (/password|credit.?card|ssn|cvv|card.?number|security code|expiration/i.test(targetText)
      || /password|credit.?card|ssn|cvv|card.?number|social security/i.test(text)
      || /\b\d{3}-?\d{2}-?\d{4}\b/.test(text)
      || (digits.length >= 13 && digits.length <= 19)
      || HIGH_IMPACT_PAGE.test(pageText)) return true;
  }

  if (tool === 'browser_select_option') {
    const optionText = [targetText, args?.value].filter(Boolean).join(' ');
    if (HIGH_IMPACT_ACTION.test(optionText) || HIGH_IMPACT_PAGE.test(pageText)) return true;
  }

  if (tool === 'browser_click') {
    if (!observation) return true;
    if (HIGH_IMPACT_ACTION.test(targetText) || HIGH_IMPACT_PAGE.test(pageText)) return true;
    if (!/^e\d+$/.test(target) && elements.some((element) =>
      HIGH_IMPACT_ACTION.test([element?.name, element?.role, element?.type, element?.ariaLabel, element?.text, element?.label, element?.value, element?.placeholder].filter(Boolean).join(' ')))) return true;
    return false;
  }

  if (tool === 'browser_press' && /\b(?:Enter|NumpadEnter|Space|Return)\b/i.test(String(args?.key || ''))) {
    return !observation
      || HIGH_IMPACT_PAGE.test(pageText)
      || elements.some((element) => HIGH_IMPACT_ACTION.test([element?.name, element?.role, element?.type].filter(Boolean).join(' ')));
  }

  return false;
}