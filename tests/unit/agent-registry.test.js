import { describe, it, expect } from 'vitest';
import { AGENT_DEFINITIONS, AGENT_TYPES, AGENT_STATUS } from '../../agents/registry.js';

describe('agent registry module boundary', () => {
  it('exports stable constants and 90 unique definitions', () => {
    expect(AGENT_DEFINITIONS).toHaveLength(90);
    expect(new Set(AGENT_DEFINITIONS.map((x) => x.id)).size).toBe(90);
    expect(AGENT_TYPES.ACTIVE).toBe('active');
    expect(AGENT_STATUS.IDLE).toBe('idle');
  });
});
