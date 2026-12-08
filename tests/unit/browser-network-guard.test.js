import { afterEach, describe, expect, it, vi } from "vitest";
import { checkBrowserHost, checkBrowserRequest } from "../../control/policy.js";
import { installRequestGuard } from "../../browser/index.js";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("browser host policy", () => {
  it("blocks private, loopback, link-local and reserved IPv4 targets", () => {
    vi.stubEnv("CONTROL_BROWSER_ALLOWLIST", "example.com");
    for (const url of [
      "http://0.0.0.0/", "http://10.0.0.1/", "http://100.64.0.1/",
      "http://127.0.0.1/", "http://169.254.169.254/", "http://172.16.0.1/",
      "http://192.168.1.1/", "http://198.18.0.1/", "http://224.0.0.1/",
    ]) expect(checkBrowserHost(url).allow, url).toBe(false);
  });

  it("blocks local and reserved hostnames plus private IPv6 ranges", () => {
    vi.stubEnv("CONTROL_BROWSER_ALLOWLIST", "example.com");
    for (const url of [
      "http://localhost/", "http://printer.local/", "http://service.internal/",
      "http://metadata.google.internal/", "http://host.test/", "http://host.onion/",
      "http://[::]/", "http://[::1]/", "http://[fc00::1]/", "http://[fe80::1]/",
      "http://[ff02::1]/", "http://[2001:db8::1]/",
    ]) expect(checkBrowserHost(url).allow, url).toBe(false);
  });

  it("permits ephemeral loopback fixtures only in explicit test mode", () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("CONTROL_BROWSER_ALLOW_LOOPBACK_TEST_TARGETS", "true");
    vi.stubEnv("CONTROL_BROWSER_ALLOWLIST", "127.0.0.1");
    expect(checkBrowserHost("http://127.0.0.1:38187/").allow).toBe(true);

    vi.stubEnv("NODE_ENV", "production");
    expect(checkBrowserHost("http://127.0.0.1:38187/").allow).toBe(false);
  });

  it("keeps main-frame navigation allowlisted while permitting safe public subresources", () => {
    vi.stubEnv("CONTROL_BROWSER_ALLOWLIST", "example.com");
    expect(checkBrowserHost("https://www.example.com/").allow).toBe(true);
    expect(checkBrowserHost("https://unlisted.example.net/").allow).toBe(false);
    expect(checkBrowserHost("https://cdn.example.net/app.js", { requireAllowlist: false }).allow).toBe(true);
    expect(checkBrowserHost("http://127.0.0.1/secret", { requireAllowlist: false }).allow).toBe(false);
  });
});

describe("DNS-aware browser request policy", () => {
  it("rejects DNS answers that point to private or reserved networks", async () => {
    vi.stubEnv("CONTROL_BROWSER_ALLOWLIST", "example.com");
    for (const address of ["127.0.0.1", "10.1.2.3", "169.254.169.254", "192.168.0.1", "::1", "fc00::1", "fe80::1"]) {
      const decision = await checkBrowserRequest("https://example.com/", { lookupHost: async () => [{ address }] });
      expect(decision.allow, address).toBe(false);
    }
  });

  it("rejects mixed public/private DNS answers and DNS failures", async () => {
    vi.stubEnv("CONTROL_BROWSER_ALLOWLIST", "example.com");
    const mixed = await checkBrowserRequest("https://example.com/", { lookupHost: async () => [
      { address: "93.184.216.34" }, { address: "10.0.0.1" },
    ] });
    expect(mixed.allow).toBe(false);
    const failure = await checkBrowserRequest("https://example.com/", { lookupHost: async () => { throw new Error("NXDOMAIN"); } });
    expect(failure.allow).toBe(false);
  });

  it("allows a hostname only when every DNS answer is public", async () => {
    vi.stubEnv("CONTROL_BROWSER_ALLOWLIST", "example.com");
    const decision = await checkBrowserRequest("https://example.com/", { lookupHost: async () => [
      { address: "93.184.216.34" }, { address: "2606:2800:220:1:248:1893:25c8:1946" },
    ] });
    expect(decision.allow).toBe(true);
  });
});

describe("per-page browser request guard", () => {
  it("installs once and blocks disallowed redirects and private subresources", async () => {
    vi.stubEnv("CONTROL_BROWSER_ALLOWLIST", "example.com");
    const handlers = [];
    const page = { route: vi.fn(async (pattern, handler) => { handlers.push({ pattern, handler }); }) };
    const validateRequest = async (url, options) => checkBrowserHost(url, options);
    await installRequestGuard(page, { validateRequest });
    await installRequestGuard(page, { validateRequest });
    expect(page.route).toHaveBeenCalledTimes(1);
    expect(handlers[0].pattern).toBe("**/*");
    const handler = handlers[0].handler;
    const run = async (url, isNavigationRequest) => {
      const route = {
        request: () => ({ url: () => url, isNavigationRequest: () => isNavigationRequest }),
        continue: vi.fn(async () => undefined),
        abort: vi.fn(async () => undefined),
      };
      await handler(route);
      return route;
    };

    const allowedNavigation = await run("https://example.com/", true);
    expect(allowedNavigation.continue).toHaveBeenCalledOnce();
    expect(allowedNavigation.abort).not.toHaveBeenCalled();

    const blockedRedirect = await run("https://evil.example.net/", true);
    expect(blockedRedirect.abort).toHaveBeenCalledWith("blockedbyclient");

    const blockedPrivateSubresource = await run("http://169.254.169.254/latest/meta-data", false);
    expect(blockedPrivateSubresource.abort).toHaveBeenCalledWith("blockedbyclient");

    const allowedPublicSubresource = await run("https://cdn.example.net/app.js", false);
    expect(allowedPublicSubresource.continue).toHaveBeenCalledOnce();

    const dataResource = await run("data:image/png;base64,AAAA", false);
    expect(dataResource.continue).toHaveBeenCalledOnce();
  });
});
