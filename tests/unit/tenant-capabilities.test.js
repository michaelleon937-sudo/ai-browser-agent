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

  it('requires Client Twin write scope for Nexora batch sync', () => {
    expect(authorizeCapability('miracle.twin.sync_batch', ['client_twin:read'])).toMatchObject({ allow: false, requiredCapability: 'client_twin:write' });
    expect(authorizeCapability('miracle.twin.sync_batch', ['client_twin:write']).allow).toBe(true);
  });

  it('requires opportunity write scope for batch Radar imports', () => {
    expect(authorizeCapability('miracle.radar.ingest_batch', ['opportunity:read'])).toMatchObject({ allow: false, requiredCapability: 'opportunity:write' });
    expect(authorizeCapability('miracle.radar.ingest_batch', ['opportunity:write']).allow).toBe(true);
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

  it('keeps emergency kill access in the explicit safety scope', () => {
    expect(requiredCapability('safety.kill')).toBe('fleet:safety:operate');
    expect(authorizeCapability('safety.kill', ['fleet:read'])).toMatchObject({ allow: false, requiredCapability: 'fleet:safety:operate' });
  });

  it('does not grant unknown capabilities and supports only explicit legacy wildcard', () => {
    expect(authorizeCapability('fleet.list', ['unrelated:scope']).allow).toBe(false);
    expect(authorizeCapability('fleet.tick', ['*']).allow).toBe(true);
  });
});
