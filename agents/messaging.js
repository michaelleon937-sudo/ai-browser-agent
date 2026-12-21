// agents/messaging.js
// Agent-to-Agent Messaging Protocol.
// Agents send structured messages (request, result, critique, handoff, signal)
// via the fleet Event Bus. Messages are also persisted per journey for audit + scratchpad.

import { nanoid } from 'nanoid';
import { emit, on, FLEET_EVENTS } from './fleet.js';
import { kv } from '../database/index.js';

export const MESSAGE_TYPES = Object.freeze({
  REQUEST: 'request',       // Agent A asks Agent B to do work
  RESULT: 'result',         // Agent B returns outcome
  CRITIQUE: 'critique',     // Critic agent challenges a plan/result
  HANDOFF: 'handoff',       // Explicit transfer of ownership
  SIGNAL: 'signal',         // Soft signal / observation
  JUDGEMENT: 'judgement',   // Judge agent final decision
  QUERY: 'query',           // Ask for context / memory
  REPLY: 'reply',
});

const JOURNEY_MSG_PREFIX = 'swarm:msgs:';
const INBOX_PREFIX = 'swarm:inbox:';

/**
 * Send a structured message from one agent to another (or broadcast).
 */
export function sendMessage({
  from,
  to = null,          // null = broadcast / journey-wide
  type = MESSAGE_TYPES.SIGNAL,
  journeyId = null,
  subject = '',
  body = null,
  data = {},
  confidence = null,
  requiresReply = false,
} = {}) {
  if (!from) throw new Error('sendMessage requires from');
  const id = nanoid(12);
  const message = {
    id,
    from,
    to,
    type,
    journeyId,
    subject,
    body,
    data,
    confidence,
    requiresReply,
    at: new Date().toISOString(),
  };

  // Persist on journey timeline
  if (journeyId) {
    const key = `${JOURNEY_MSG_PREFIX}${journeyId}`;
    const list = kv.get(key) || [];
    list.push(message);
    kv.set(key, list.slice(-200)); // ring buffer
  }

  // Per-agent inbox
  if (to) {
    const inboxKey = `${INBOX_PREFIX}${to}`;
    const inbox = kv.get(inboxKey) || [];
    inbox.push(message);
    kv.set(inboxKey, inbox.slice(-100));
  }

  // Event bus
  emit(FLEET_EVENTS.TRIGGER_AGENT || 'agent.message', {
    messageId: id,
    from,
    to,
    type,
    journeyId,
    subject,
    message,
  });
  emit('swarm.message', { message });

  return message;
}

export function getJourneyMessages(journeyId, { limit = 100 } = {}) {
  if (!journeyId) return [];
  const list = kv.get(`${JOURNEY_MSG_PREFIX}${journeyId}`) || [];
  return list.slice(-limit);
}

export function getAgentInbox(agentId, { limit = 50, clear = false } = {}) {
  const key = `${INBOX_PREFIX}${agentId}`;
  const inbox = kv.get(key) || [];
  if (clear) kv.set(key, []);
  return inbox.slice(-limit);
}

/**
 * Request work from another agent (returns message; caller may wait or continue async).
 */
export function requestAgentWork({
  from,
  to,
  journeyId,
  subject,
  goal,
  data = {},
  confidence = null,
}) {
  return sendMessage({
    from,
    to,
    type: MESSAGE_TYPES.REQUEST,
    journeyId,
    subject: subject || `Work request: ${goal || ''}`,
    body: goal,
    data,
    confidence,
    requiresReply: true,
  });
}

export function replyWithResult({
  from,
  to,
  journeyId,
  inReplyTo,
  subject = 'Result',
  result = {},
  confidence = null,
  ok = true,
}) {
  return sendMessage({
    from,
    to,
    type: MESSAGE_TYPES.RESULT,
    journeyId,
    subject,
    body: ok ? 'success' : 'failed',
    data: { inReplyTo, ok, result },
    confidence,
  });
}

export function handoff({
  from,
  to,
  journeyId,
  reason,
  context = {},
  confidence = null,
}) {
  return sendMessage({
    from,
    to,
    type: MESSAGE_TYPES.HANDOFF,
    journeyId,
    subject: `Handoff → ${to}`,
    body: reason,
    data: { context },
    confidence,
  });
}

// Convenience: listen for messages addressed to an agent
export function onAgentMessage(agentId, handler) {
  return on('swarm.message', (event) => {
    const msg = event.message;
    if (!msg) return;
    if (msg.to === agentId || msg.to === null) {
      try { handler(msg, event); } catch (err) {
        console.error(`[messaging] handler error for ${agentId}:`, err.message);
      }
    }
  });
}
