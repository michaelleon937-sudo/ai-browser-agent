#!/usr/bin/env node
// cli/fleet-cli.js
// Fleet CLI — fleet status | tick <agentId> | health | eval | kill | dashboard | dry-run

import { getFleetStatus, listAgents, getAgentCount } from '../agents/fleet.js';
import { runContinuousAgentTick } from '../agents/cloudflare-continuous.js';
import { runFleetHealthCheck, runFleetEvaluation, getFleetIntelligence } from '../agents/health.js';
import { killAgent, reviveAgent, killAllContinuous, listKilledAgents, isGlobalKillActive } from '../safety/kill-switch.js';
import { getLiveDashboard } from '../observability/dashboard.js';
import { runDryRunJourney } from '../safety/dry-run.js';
import { bootContinuousAgents } from '../agents/boot-continuous.js';
import { migrate } from '../database/index.js';

function print(obj) {
  console.log(JSON.stringify(obj, null, 2));
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  try { migrate(); } catch {}

  switch (cmd) {
    case 'status': {
      print({ ...getFleetStatus(), counts: getAgentCount() });
      break;
    }
    case 'list': {
      const type = rest[0];
      print({ agents: listAgents(type ? { type } : {}).map((a) => ({
        id: a.id, name: a.name, type: a.type, continuous: a.continuous, status: a.status, schedule: a.schedule,
      })) });
      break;
    }
    case 'tick': {
      const agentId = rest[0];
      if (!agentId) {
        console.error('Usage: fleet tick <agentId>');
        process.exit(1);
      }
      print(await runContinuousAgentTick(agentId));
      break;
    }
    case 'health': {
      print(runFleetHealthCheck());
      break;
    }
    case 'eval': {
      print(runFleetEvaluation());
      break;
    }
    case 'intelligence': {
      print(getFleetIntelligence());
      break;
    }
    case 'dashboard': {
      print(getLiveDashboard());
      break;
    }
    case 'boot': {
      print(bootContinuousAgents());
      break;
    }
    case 'kill': {
      const agentId = rest[0];
      if (agentId === '--all-continuous') {
        print(killAllContinuous({ reason: 'cli' }));
      } else if (!agentId) {
        console.error('Usage: fleet kill <agentId> | fleet kill --all-continuous');
        process.exit(1);
      } else {
        print(killAgent(agentId, { reason: 'cli' }));
      }
      break;
    }
    case 'revive': {
      const agentId = rest[0];
      if (!agentId) {
        console.error('Usage: fleet revive <agentId>');
        process.exit(1);
      }
      print(reviveAgent(agentId, { operatorId: 'cli' }));
      break;
    }
    case 'killed': {
      print({ globalKill: isGlobalKillActive(), killed: listKilledAgents() });
      break;
    }
    case 'dry-run': {
      const goal = rest.join(' ') || 'Sample dry-run goal: website for local business';
      print(await runDryRunJourney({ goal }));
      break;
    }
    default: {
      console.log(`Fleet CLI

Usage:
  node cli/fleet-cli.js status
  node cli/fleet-cli.js list [type]
  node cli/fleet-cli.js tick <agentId>
  node cli/fleet-cli.js health
  node cli/fleet-cli.js eval
  node cli/fleet-cli.js intelligence
  node cli/fleet-cli.js dashboard
  node cli/fleet-cli.js boot
  node cli/fleet-cli.js kill <agentId>
  node cli/fleet-cli.js kill --all-continuous
  node cli/fleet-cli.js revive <agentId>
  node cli/fleet-cli.js killed
  node cli/fleet-cli.js dry-run [goal text]
`);
      process.exit(cmd ? 1 : 0);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
