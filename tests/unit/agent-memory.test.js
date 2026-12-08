import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-memory-'));
process.env.DATA_DIR = root;
process.env.DATABASE_PATH = path.join(root, 'agent.db');
process.env.NODE_ENV = 'test';

const database = await import('../../database/index.js');
const { withTenant } = await import('../../browser/tenant-context.js');

beforeAll(() => database.migrate());
afterAll(() => {
  try { database.closeDb(); } catch {}
  fs.rmSync(root, { recursive: true, force: true });
});

describe('tenant-scoped episodic agent memory', () => {
  it('stores and recalls objective episodes using objective type and keyword relevance', () => {
    withTenant('memory-a', () => {
      database.migrate();
      database.agentMemory.recordEpisode({
        id: 'episode-revenue-1',
        objective: 'Analyze revenue and identify follow-up opportunities',
        objectiveType: 'REVENUE_INTELLIGENCE',
        status: 'COMPLETED',
        planner: 'MODEL_DECOMPOSED_ORCHESTRATOR',
        toolSequence: ['revenue.intelligence:success', 'growth.opportunity_radar:success'],
        resultSummary: 'Objective completed; 3 successful steps; QA PASSED.',
        qualityStatus: 'PASSED',
        quality: { status: 'PASSED', verifiedStepCount: 2, expectedStepCount: 2 },
      });
      const recalled = database.agentMemory.recallEpisodes({
        objective: 'revenue follow-up analysis',
        objectiveType: 'REVENUE_INTELLIGENCE',
        limit: 5,
      });
      expect(recalled).toHaveLength(1);
      expect(recalled[0].id).toBe('episode-revenue-1');
      expect(recalled[0].toolSequence).toContain('revenue.intelligence:success');
      expect(recalled[0].qualityStatus).toBe('PASSED');
    });
  });

  it("does not expose another tenant's episodes", () => {
    withTenant('memory-a', () => expect(database.agentMemory.listEpisodes()).toHaveLength(1));
    withTenant('memory-b', () => {
      database.migrate();
      expect(database.agentMemory.listEpisodes()).toHaveLength(0);
    });
  });

  it('redacts secret-shaped summaries and bounds stored tool sequences', () => {
    withTenant('memory-a', () => {
      const episode = database.agentMemory.recordEpisode({
        id: 'episode-redaction', objective: 'Audit API configuration', status: 'FAILED',
        resultSummary: 'token=super-secret Bearer abcdef',
        toolSequence: Array.from({ length: 60 }, (_, i) => `tool-${i}`),
      });
      expect(episode.resultSummary).not.toContain('super-secret');
      expect(episode.resultSummary).not.toContain('abcdef');
      expect(episode.toolSequence).toHaveLength(40);
    });
  });
});
