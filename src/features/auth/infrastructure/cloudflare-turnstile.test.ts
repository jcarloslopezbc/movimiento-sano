import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { createTurnstileVerifier, readTurnstileEnv } = await import("./cloudflare-turnstile");

afterEach(() => vi.restoreAllMocks());

function fakeFetch(status: number, body: unknown) {
  return vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify(body), { status }));
}

describe("readTurnstileEnv", () => {
  it("is on only with both keys, and logs when only one is set", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(readTurnstileEnv({})).toBeNull();
    expect(error).not.toHaveBeenCalled();
    expect(readTurnstileEnv({ TURNSTILE_SITE_KEY: "site" })).toBeNull();
    expect(readTurnstileEnv({ TURNSTILE_SECRET_KEY: "secret" })).toBeNull();
    expect(error).toHaveBeenCalledTimes(2);
    expect(readTurnstileEnv({ TURNSTILE_SITE_KEY: " site ", TURNSTILE_SECRET_KEY: " secret " })).toEqual({ siteKey: "site", secretKey: "secret" });
  });
});

describe("createTurnstileVerifier", () => {
  it("sends the secret, the token and the visitor's IP to siteverify", async () => {
    const fetchImpl = fakeFetch(200, { success: true });
    expect(await createTurnstileVerifier("secret", fetchImpl).verify("tok", "203.0.113.7")).toBe("ok");
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    expect(init.method).toBe("POST");
    const body = new URLSearchParams(String(init.body));
    expect(Object.fromEntries(body)).toEqual({ secret: "secret", response: "tok", remoteip: "203.0.113.7" });
  });

  it("omits the IP when there is none", async () => {
    const fetchImpl = fakeFetch(200, { success: true });
    await createTurnstileVerifier("secret", fetchImpl).verify("tok", undefined);
    expect(new URLSearchParams(String(fetchImpl.mock.calls[0]![1].body)).has("remoteip")).toBe(false);
  });

  it("refuses a token Cloudflare rejects, spent or expired", async () => {
    for (const codes of [["invalid-input-response"], ["timeout-or-duplicate"]]) {
      expect(await createTurnstileVerifier("secret", fakeFetch(200, { success: false, "error-codes": codes })).verify("tok", undefined)).toBe("failed");
    }
  });

  it("reports Cloudflare being unreachable or misconfigured as unavailable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await createTurnstileVerifier("secret", fakeFetch(500, {})).verify("tok", undefined)).toBe("unavailable");
    expect(await createTurnstileVerifier("bad", fakeFetch(200, { success: false, "error-codes": ["invalid-input-secret"] })).verify("tok", undefined)).toBe("unavailable");
    const throwing = vi.fn(async () => {
      throw new Error("network");
    });
    expect(await createTurnstileVerifier("secret", throwing).verify("tok", undefined)).toBe("unavailable");
  });
});
