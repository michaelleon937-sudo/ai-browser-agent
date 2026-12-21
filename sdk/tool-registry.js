// sdk/tool-registry.js
// Type-safe Tool Registry — JSON Schema (Zod-like) validation without hard Zod dependency.

const registry = new Map();

/**
 * Minimal schema validator (subset): type, required, properties.
 */
export function validateAgainstSchema(schema, data) {
  if (!schema) return { ok: true };
  const errors = [];
  if (schema.type === 'object') {
    if (data == null || typeof data !== 'object' || Array.isArray(data)) {
      return { ok: false, errors: ['expected object'] };
    }
    for (const key of schema.required || []) {
      if (data[key] === undefined) errors.push(`missing required: ${key}`);
    }
    for (const [key, prop] of Object.entries(schema.properties || {})) {
      if (data[key] === undefined) continue;
      if (prop.type && typeof data[key] !== prop.type && !(prop.type === 'integer' && Number.isInteger(data[key]))) {
        // allow number for integer loosely
        if (!(prop.type === 'number' && typeof data[key] === 'number')) {
          errors.push(`${key}: expected ${prop.type}`);
        }
      }
      if (prop.enum && !prop.enum.includes(data[key])) {
        errors.push(`${key}: must be one of ${prop.enum.join(', ')}`);
      }
    }
  }
  return errors.length ? { ok: false, errors } : { ok: true };
}

export function registerTool(name, { description = '', schema = null, handler = null, mutating = false } = {}) {
  registry.set(name, { name, description, schema, handler, mutating });
  return registry.get(name);
}

export function getToolSchema(name) {
  return registry.get(name) || null;
}

export function listToolSchemas() {
  return [...registry.values()].map(({ name, description, schema, mutating }) => ({
    name,
    description,
    schema,
    mutating,
  }));
}

export function validateToolArgs(name, args) {
  const tool = registry.get(name);
  if (!tool) return { ok: false, errors: [`unknown tool: ${name}`] };
  return validateAgainstSchema(tool.schema, args || {});
}

// Register core fleet/swarm/obs schemas
registerTool('fleet.status', {
  description: 'Fleet status snapshot',
  schema: { type: 'object', properties: {}, required: [] },
});
registerTool('swarm.plan', {
  description: 'Plan with swarm intelligence',
  schema: {
    type: 'object',
    properties: {
      goal: { type: 'string' },
      journeyId: { type: 'string' },
      confidence: { type: 'number' },
    },
    required: ['goal'],
  },
  mutating: true,
});
registerTool('obs.dashboard', {
  description: 'Live fleet dashboard',
  schema: { type: 'object', properties: {}, required: [] },
});
registerTool('domain.tenders.search', {
  description: 'Search East Africa tenders',
  schema: {
    type: 'object',
    properties: {
      query: { type: 'string' },
      country: { type: 'string' },
      limit: { type: 'number' },
    },
    required: [],
  },
});

export function openApiFragment() {
  const paths = {};
  for (const tool of listToolSchemas()) {
    paths[`/api/control/v1/tools/${tool.name}`] = {
      post: {
        summary: tool.description || tool.name,
        requestBody: {
          content: {
            'application/json': {
              schema: tool.schema || { type: 'object' },
            },
          },
        },
        responses: {
          200: { description: 'Tool result' },
          403: { description: 'Policy denied' },
        },
      },
    };
  }
  return {
    openapi: '3.0.3',
    info: { title: 'AI Browser Agent Control API', version: 'v1' },
    paths,
  };
}
