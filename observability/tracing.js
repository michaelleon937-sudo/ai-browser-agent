// observability/tracing.js
// Full Trajectory Tracing — OpenTelemetry-style spans for journeys, steps, tool calls.

import { nanoid } from 'nanoid';
import { kv } from '../database/index.js';

const TRACE_PREFIX = 'obs:trace:';
const SPAN_PREFIX = 'obs:span:';
const ACTIVE_PREFIX = 'obs:active:';

/**
 * Start a root trace for a journey.
 */
export function startTrace({ journeyId, name = 'journey', attributes = {} } = {}) {
  const traceId = journeyId || nanoid(16);
  const spanId = nanoid(10);
  const trace = {
    traceId,
    rootSpanId: spanId,
    name,
    status: 'running',
    startedAt: new Date().toISOString(),
    endedAt: null,
    attributes,
    spanIds: [spanId],
    totalCostUsd: 0,
    totalTokens: 0,
    totalLatencyMs: 0,
  };
  kv.set(`${TRACE_PREFIX}${traceId}`, trace);
  kv.set(`${SPAN_PREFIX}${spanId}`, {
    spanId,
    traceId,
    parentSpanId: null,
    name,
    kind: 'journey',
    status: 'running',
    startedAt: trace.startedAt,
    endedAt: null,
    attributes,
    events: [],
    costUsd: 0,
    tokens: 0,
    latencyMs: 0,
  });
  kv.set(`${ACTIVE_PREFIX}${traceId}`, spanId);
  return { traceId, spanId };
}

/**
 * Start a child span (step, tool call, agent work).
 */
export function startSpan({
  traceId,
  parentSpanId = null,
  name,
  kind = 'internal',
  attributes = {},
} = {}) {
  if (!traceId) throw new Error('traceId required');
  const spanId = nanoid(10);
  const parent = parentSpanId || kv.get(`${ACTIVE_PREFIX}${traceId}`) || null;
  const span = {
    spanId,
    traceId,
    parentSpanId: parent,
    name,
    kind, // journey | step | tool | agent | critique | handoff
    status: 'running',
    startedAt: new Date().toISOString(),
    endedAt: null,
    attributes,
    events: [],
    costUsd: 0,
    tokens: 0,
    latencyMs: 0,
  };
  kv.set(`${SPAN_PREFIX}${spanId}`, span);
  const trace = kv.get(`${TRACE_PREFIX}${traceId}`);
  if (trace) {
    trace.spanIds = [...(trace.spanIds || []), spanId];
    kv.set(`${TRACE_PREFIX}${traceId}`, trace);
  }
  kv.set(`${ACTIVE_PREFIX}${traceId}`, spanId);
  return span;
}

export function addSpanEvent(spanId, name, attributes = {}) {
  const span = kv.get(`${SPAN_PREFIX}${spanId}`);
  if (!span) return null;
  span.events.push({ name, at: new Date().toISOString(), attributes });
  kv.set(`${SPAN_PREFIX}${spanId}`, span);
  return span;
}

export function endSpan(spanId, {
  status = 'ok',
  attributes = {},
  costUsd = 0,
  tokens = 0,
  error = null,
} = {}) {
  const span = kv.get(`${SPAN_PREFIX}${spanId}`);
  if (!span) return null;
  const endedAt = new Date().toISOString();
  const latencyMs = Math.max(0, new Date(endedAt) - new Date(span.startedAt));
  span.status = status;
  span.endedAt = endedAt;
  span.latencyMs = latencyMs;
  span.costUsd = Number(costUsd) || 0;
  span.tokens = Number(tokens) || 0;
  span.attributes = { ...span.attributes, ...attributes };
  if (error) span.error = String(error).slice(0, 500);
  kv.set(`${SPAN_PREFIX}${spanId}`, span);

  const trace = kv.get(`${TRACE_PREFIX}${span.traceId}`);
  if (trace) {
    trace.totalCostUsd = (trace.totalCostUsd || 0) + span.costUsd;
    trace.totalTokens = (trace.totalTokens || 0) + span.tokens;
    trace.totalLatencyMs = (trace.totalLatencyMs || 0) + latencyMs;
    kv.set(`${TRACE_PREFIX}${span.traceId}`, trace);
  }
  return span;
}

export function endTrace(traceId, { status = 'ok' } = {}) {
  const trace = kv.get(`${TRACE_PREFIX}${traceId}`);
  if (!trace) return null;
  trace.status = status;
  trace.endedAt = new Date().toISOString();
  kv.set(`${TRACE_PREFIX}${traceId}`, trace);
  kv.delete(`${ACTIVE_PREFIX}${traceId}`);
  return trace;
}

export function getTrace(traceId) {
  const trace = kv.get(`${TRACE_PREFIX}${traceId}`);
  if (!trace) return null;
  const spans = (trace.spanIds || []).map((id) => kv.get(`${SPAN_PREFIX}${id}`)).filter(Boolean);
  return { ...trace, spans };
}

export function listRecentTraces({ limit = 30 } = {}) {
  // kv has no list-all; maintain a ring index
  const index = kv.get('obs:trace:index') || [];
  return index.slice(0, limit).map((id) => getTrace(id)).filter(Boolean);
}

export function indexTrace(traceId) {
  const index = kv.get('obs:trace:index') || [];
  if (!index.includes(traceId)) {
    index.unshift(traceId);
    kv.set('obs:trace:index', index.slice(0, 200));
  }
}

/**
 * Record a tool call as a span (convenience).
 */
export function traceToolCall({
  traceId,
  parentSpanId,
  toolName,
  args = {},
  result = null,
  error = null,
  costUsd = 0,
  tokens = 0,
  latencyMs = null,
} = {}) {
  const span = startSpan({
    traceId,
    parentSpanId,
    name: `tool:${toolName}`,
    kind: 'tool',
    attributes: { toolName, argsPreview: JSON.stringify(args).slice(0, 300) },
  });
  endSpan(span.spanId, {
    status: error ? 'error' : 'ok',
    costUsd,
    tokens,
    error,
    attributes: {
      hasResult: result != null,
      latencyMsOverride: latencyMs,
    },
  });
  if (traceId) indexTrace(traceId);
  return span;
}
