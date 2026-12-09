import { afterEach, describe, expect, it, vi } from "vitest";
import { callNexoraAssistant } from "../../cloudflare/email-runtime.js";

const message = {
  externalMessageId: "synthetic-message-1",
  conversationId: "synthetic-conversation-1",
  sender: "customer@example.invalid",
  senderName: "Synthetic Customer",
  subject: "Request for a quotation",
  body: "Please explain the services and what information you need.",
};

afterEach(() => vi.unstubAllGlobals());

describe("Cloudflare AI Preview email draft fallback", () => {
  it("creates a draft from the AI binding and always requires human review", async () => {
    const run = vi.fn().mockResolvedValue({
      choices: [{ message: { content: JSON.stringify({
        reply: "Thank you for contacting Nexora. Please share your project requirements.",
        summary: "Customer asks about services and quotation requirements.",
        language: "en",
        confidence: 0.99,
        requiresHumanReview: false,
        autoSendEligible: true,
        extractedRequirements: { service: "quotation" },
        missingFields: ["scope", "deadline"],
      }) } }],
    });
    const result = await callNexoraAssistant(message, [], { AI: { run }, AI_MODEL: "@cf/openai/gpt-oss-20b" });

    expect(run).toHaveBeenCalledOnce();
    expect(run).toHaveBeenCalledWith("@cf/openai/gpt-oss-20b", expect.objectContaining({
      max_tokens: 900,
      temperature: 0.2,
      messages: expect.arrayContaining([expect.objectContaining({ role: "system" })]),
    }));
    expect(result).toMatchObject({
      ok: true,
      provider: "cloudflare_ai_preview_fallback",
      reply: "Thank you for contacting Nexora. Please share your project requirements.",
      requiresHumanReview: true,
      autoSendEligible: false,
      escalationReason: "Cloudflare AI Preview draft; human approval is mandatory.",
    });
    expect(result.confidence).toBeLessThanOrEqual(0.7);
  });

  it("prefers the authenticated Nexora bridge when it succeeds", async () => {
    const run = vi.fn();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      ok: true, reply: "Nexora bridge draft", intent: "general_inquiry", confidence: 0.8,
    }), { status: 200, headers: { "content-type": "application/json" } })));
    const result = await callNexoraAssistant(message, [], {
      NEXORA_EMAIL_ASSISTANT_URL: "https://preview.example.invalid/assistant",
      NEXORA_EMAIL_AGENT_SHARED_SECRET: "preview-test-secret",
      AI: { run },
    });
    expect(result.reply).toBe("Nexora bridge draft");
    expect(run).not.toHaveBeenCalled();
  });

  it("falls back to Cloudflare AI when the Nexora bridge is protected or unavailable", async () => {
    const run = vi.fn().mockResolvedValue({ response: JSON.stringify({ reply: "A safe draft", language: "sw" }) });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("unauthorized", { status: 401 })));
    const result = await callNexoraAssistant(message, [], {
      NEXORA_EMAIL_ASSISTANT_URL: "https://preview.example.invalid/assistant",
      NEXORA_EMAIL_AGENT_SHARED_SECRET: "preview-test-secret",
      AI: { run },
    });
    expect(run).toHaveBeenCalledOnce();
    expect(result.reply).toBe("A safe draft");
    expect(result.language).toBe("sw");
    expect(result.requiresHumanReview).toBe(true);
    expect(result.autoSendEligible).toBe(false);
  });

  it("fails closed when neither Nexora nor Cloudflare AI is configured", async () => {
    await expect(callNexoraAssistant(message, [], {})).rejects.toThrow(/Cloudflare AI binding is not configured/);
  });
});
