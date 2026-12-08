import { afterEach, describe, expect, it, vi } from "vitest";
import { checkBrowserHost } from "../../control/policy.js";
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

  it("keeps main-frame navigation allowlisted while permitting safe public subresources", () => {
    vi.stubEnv("CONTROL_BROWSER_ALLOWLIST", "example.com");
    expect(checkBrowserHost("https://www.example.com/").allow).toBe(true);
    expect(checkBrowserHost("https://unlisted.example.net/").allow).toBe(false);
    expect(checkBrowserHost("https://cdn.example.net/app.js", { requireAllowlist: false }).allow).toBe(true);
    expect(checkBrowserHost("http://127.0.0.1/secret", { requireAllowlist: false }).allow).toBe(false);
  });
});

describe("per-page browser request guard", () => {
  it("installs once and blocks disallowed redirects and private subresources", async () => {
    vi.stubEnv("CONTROL_BROWSER_ALLOWLIST", "example.com");
    const handlers = [];
    const page = { route: vi.fn(async (pattern, handler) => { handlers.push({ pattern, handler }); }) };
    await installRequestGuard(page);
    await installRequestGuard(page);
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
