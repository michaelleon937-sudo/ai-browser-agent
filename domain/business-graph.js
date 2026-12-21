// domain/business-graph.js
// Local Business Graph — competitors, partners, suppliers (East Africa).

import { nanoid } from 'nanoid';
import { kv } from '../database/index.js';
import { vectorUpsert, vectorQuery } from '../cloudflare/runtime.js';

const NODE_PREFIX = 'domain:bg:node:';
const EDGE_PREFIX = 'domain:bg:edge:';

export const NODE_TYPES = Object.freeze({
  COMPANY: 'company',
  PERSON: 'person',
  SECTOR: 'sector',
  LOCATION: 'location',
});

export const EDGE_TYPES = Object.freeze({
  COMPETITOR: 'competitor',
  PARTNER: 'partner',
  SUPPLIER: 'supplier',
  CLIENT: 'client',
  LOCATED_IN: 'located_in',
  OPERATES_IN: 'operates_in',
});

export function upsertNode({ id, type = NODE_TYPES.COMPANY, name, country, sector, metadata = {} } = {}) {
  const nodeId = id || nanoid(10);
  const node = {
    id: nodeId,
    type,
    name: name || 'Unknown',
    country: country || null,
    sector: sector || null,
    metadata,
    updatedAt: new Date().toISOString(),
  };
  kv.set(`${NODE_PREFIX}${nodeId}`, node);
  const index = kv.get('domain:bg:nodes') || [];
  if (!index.includes(nodeId)) {
    index.unshift(nodeId);
    kv.set('domain:bg:nodes', index.slice(0, 1000));
  }
  vectorUpsert({
    id: nodeId,
    namespace: 'business-graph',
    text: `${node.name} ${node.country || ''} ${node.sector || ''} ${JSON.stringify(metadata)}`,
    metadata: { type, country, sector },
  });
  return node;
}

export function getNode(id) {
  return kv.get(`${NODE_PREFIX}${id}`) || null;
}

export function linkNodes({ from, to, type = EDGE_TYPES.COMPETITOR, weight = 1, metadata = {} } = {}) {
  const id = `${from}:${type}:${to}`;
  const edge = {
    id,
    from,
    to,
    type,
    weight,
    metadata,
    at: new Date().toISOString(),
  };
  kv.set(`${EDGE_PREFIX}${id}`, edge);
  const index = kv.get('domain:bg:edges') || [];
  if (!index.includes(id)) {
    index.unshift(id);
    kv.set('domain:bg:edges', index.slice(0, 2000));
  }
  return edge;
}

export function neighbors(nodeId, { type, limit = 20 } = {}) {
  const index = kv.get('domain:bg:edges') || [];
  const edges = index
    .map((id) => kv.get(`${EDGE_PREFIX}${id}`))
    .filter(Boolean)
    .filter((e) => e.from === nodeId || e.to === nodeId)
    .filter((e) => !type || e.type === type)
    .slice(0, limit);
  return edges.map((e) => ({
    edge: e,
    node: getNode(e.from === nodeId ? e.to : e.from),
  }));
}

export function searchGraph(query, { limit = 10 } = {}) {
  const hits = vectorQuery({ namespace: 'business-graph', query, limit });
  return hits.map((h) => getNode(h.id)).filter(Boolean);
}

export function getGraphStats() {
  return {
    nodes: (kv.get('domain:bg:nodes') || []).length,
    edges: (kv.get('domain:bg:edges') || []).length,
  };
}
