import { describe, expect, it } from "vitest";
import { executePreviewControlTool, resetPreviewControlMemory } from "../../cloudflare/preview-control.js";

const claims = { tenantId: "tenant-preview" };
const request = { headers: { get: () => "" } };

describe("preview website compose", () => {
  it("refuses to claim Gemini when the key is absent", async () => {
    resetPreviewControlMemory();
    const result = await executePreviewControlTool(
      "website.compose",
      { clientName: "Harbor House", brief: "A stone house on the coast with one copper light." },
      {},
      claims,
      request,
    );
    expect(result.ok).toBe(false);
    expect(result.code).toBe("gemini_not_configured");
    expect(result.geminiUsed).toBe(false);
    expect(result.html).toBeNull();
    expect(result.operational).toBe(false);
  });

  it("labels a Workers AI page as Workers AI, not Gemini", async () => {
    resetPreviewControlMemory();
    const env = {
      AI_MODEL: "@cf/openai/gpt-oss-20b",
      AI: { run: async () => ({ choices: [{ message: { content: "<html><body><h1>Harbor</h1><form action=\"/api/enquiry\"></form></body></html>" } }] }) },
    };
    const result = await executePreviewControlTool(
      "website.compose",
      { clientName: "Harbor House", industry: "architecture", brief: "A stone house on the coast.", allowWorkersAiFallback: true },
      env,
      claims,
      request,
    );
    expect(result.ok).toBe(true);
    expect(result.provider).toBe("workers-ai");
    expect(result.geminiUsed).toBe(false);
    expect(result.html).toContain("<html");
    expect(result.deployed).toBe(false);
    expect(result.publicUrl).toBeNull();
  });

  it("runs three specialist voices and keeps the other agents idle", async () => {
    resetPreviewControlMemory();
    const debate = await executePreviewControlTool(
      "swarm.debate",
      { task: "Build a hotel website and do not publish it." },
      {},
      claims,
      request,
    );
    expect(debate.voices).toHaveLength(3);
    expect(debate.runningAgents).toBe(0);
    expect(debate.registeredAgents).toBe(90);
    expect(debate.geminiUsed).toBe(false);
    const fleet = await executePreviewControlTool("fleet.status", {}, {}, claims, request);
    expect(fleet.totalAgents).toBe(90);
    expect(fleet.runningAgents).toBe(0);
    expect(fleet.idleAgents).toBe(90);
  });
});
