
import { describe, it, expect } from "vitest";
import { formatRichTelegramHtml, isAllowlistedPreviewChat } from "../telegram-comms.js";

describe("telegram-comms rich HTML and strict preview allowlist", () => {
  it("escapes untrusted HTML and formats structured Nexora Telegram HTML", () => {
    const out = formatRichTelegramHtml("Habari <script>alert(1)</script> karibu", { sensitive: false, language: "sw" });
    expect(out.parseMode).toBe("HTML");
    expect(out.html).toContain("<b>NEXORA INTELLIGENCE</b>");
    expect(out.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(out.html).not.toContain("<script>");
    expect(out.html).toContain("HALI: JIBU TAYARI");
    expect(out.html).not.toContain("🟢");
    expect(out.inlineButtons.length).toBe(1);
    expect(out.inlineButtons[0][0].callback_data).toBe("nexora:status");
  });

  it("enforces explicit configured preview chat allowlist (rejects wildcards)", () => {
    const env = { NEXORA_PREVIEW_ALLOWED_CHATS: "123456, 789012", TELEGRAM_OWNER_CHAT_ID: "999999" };
    expect(isAllowlistedPreviewChat("123456", env)).toBe(true);
    expect(isAllowlistedPreviewChat("999999", env)).toBe(true);
    expect(isAllowlistedPreviewChat("test-123456", env)).toBe(false);
    expect(isAllowlistedPreviewChat("unlisted", env)).toBe(false);
    expect(isAllowlistedPreviewChat("123456", {})).toBe(false);
  });
});
