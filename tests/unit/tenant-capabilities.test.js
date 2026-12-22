import { describe, expect, it } from 'vitest';
import { authorizeCapability, requiredCapability } from '../../control/capabilities.js';

describe('signed tenant capability authorization', () => {
  it('allows fleet read while denying fleet execution to read-only tokens', () => {
    expect(authorizeCapability('fleet.list', ['fleet:read']).allow).toBe(true);
    expect(authorizeCapability('fleet.tick', ['fleet:read'])).toMatchObject({ allow: false, requiredCapability: 'fleet:operate' });
  });

  it('separates client twin read and write permissions', () => {
    expect(authorizeCapability('miracle.twin.get', ['client_twin:read']).allow).toBe(true);
    expect(authorizeCapability('miracle.twin.update', ['client_twin:read'])).toMatchObject({ allow: false, requiredCapability: 'client_twin:write' });
  });

  it('requires communication approval scope for send-approved actions', () => {
    expect(authorizeCapability('outreach.send_approved', ['communications:read'])).toMatchObject({ allow: false, requiredCapability: 'communications:approve' });
    expect(authorizeCapability('outreach.send_approved', ['communications:approve']).allow).toBe(true);
  });

  it('requires opportunity write scope for Nexora Radar imports', () => {
    expect(authorizeCapability('miracle.radar.ingest', ['opportunity:read'])).toMatchObject({ allow: false, requiredCapability: 'opportunity:write' });
    expect(authorizeCapability('miracle.radar.ingest', ['opportunity:write']).allow).toBe(true);
  });

  it('requires both browser research and fleet orchestration scopes for deep research', () => {
    expect(authorizeCapability('supervisor.research', ['browser:research']).missingCapabilities).toContain('fleet:orchestrate');
    expect(authorizeCapability('supervisor.research', ['browser:research', 'fleet:orchestrate']).allow).toBe(true);
  });

  it('requires signed journey orchestration and communications approval scopes', () => {
    expect(authorizeCapability('supervisor.run_journey', ['fleet:orchestrate'])).toMatchObject({ allow: false, missingCapabilities: ['communications:approve'] });
  });

  it('maps the Nexora observability namespace to its explicit read capability', () => {
    expect(authorizeCapability('obs.dashboard', ['observability:read']).allow).toBe(true);
    expect(authorizeCapability('obs.dashboard', ['fleet:read']).allow).toBe(false);
  });

  it('requires orchestration capability for learning tools', () => {
    expect(authorizeCapability('learn.calibrate', ['fleet:orchestrate']).allow).toBe(true);
    expect(authorizeCapability('learn.calibrate', ['fleet:read']).allow).toBe(false);
  });

  it('requires fleet operation capability for Cloudflare and SDK tools', () => {
    expect(authorizeCapability('cloudflare.architecture', ['fleet:operate']).allow).toBe(true);
    expect(authorizeCapability('cloudflare.vector.upsert', ['fleet:operate']).allow).toBe(true);
    expect(authorizeCapability('sdk.create_agent', ['fleet:operate']).allow).toBe(true);
    expect(authorizeCapability('sdk.create_agent', ['fleet:read']).allow).toBe(false);
  });

  it('uses domain read/write scopes consistent with Nexora integration tokens', () => {
    expect(authorizeCapability('domain.tenders.list', ['domain:read']).allow).toBe(true);
    expect(authorizeCapability('domain.tenders.save', ['domain:write']).allow).toBe(true);
    expect(authorizeCapability('domain.graph.upsert', ['domain:read']).allow).toBe(false);
  });

  it('keeps emergency kill access in the explicit safety scope', () => {
    expect(requiredCapability('safety.kill')).toBe('fleet:safety:operate');
    expect(authorizeCapability('safety.kill', ['fleet:read'])).toMatchObject({ allow: false, requiredCapability: 'fleet:safety:operate' });
  });

  it('does not grant unknown capabilities and supports only explicit legacy wildcard', () => {
    expect(authorizeCapability('fleet.list', ['unrelated:scope']).allow).toBe(false);
    expect(authorizeCapability('fleet.tick', ['*']).allow).toBe(true);
  });
});
