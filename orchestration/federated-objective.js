import { runObjective, DEFAULT_AGENT_REGISTRY } from './objective-engine.js';
import { createFederatedSpecialistFactory } from './federation.js';

// Execute a normal objective with configured remote A2A specialists added to
// the existing planner/registry. The bridge is always disposed after the run.
export async function runFederatedObjective(input = {}, options = {}) {
  const {
    federation,
    tenantId,
    registry = DEFAULT_AGENT_REGISTRY,
    peerIds,
    requireRemoteApproval = true,
    ...runOptions
  } = options;
  if (!federation) throw new TypeError('A configured federation client is required');
  const bridge = await createFederatedSpecialistFactory({
    registry,
    federation,
    tenantId,
    peerIds,
    requireApproval: requireRemoteApproval,
  });
  try {
    return await runObjective(input, {
      ...runOptions,
      registry: bridge.registry,
      specialistFactory: bridge.specialistFactory,
    });
  } finally {
    bridge.dispose();
  }
}
