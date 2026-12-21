import { describe, expect, it, vi } from "vitest";

import { checkoutIpFrom, clientIpFrom, resolveAuthCredentials, supabaseAuthCredentials } from "./auth-credentials";

const PUBLISHABLE = "sb_publishable_test";
const SECRET = "sb_secret_test";

describe("checkoutIpFrom", () => {
  it("prefers the landing proxy's X-Client-IP over the shared proxy address at the end of X-Forwarded-For", () => {
    expect(checkoutIpFrom("203.0.113.200, 10.0.0.2", "198.51.100.7")).toBe("198.51.100.7");
    expect(checkoutIpFrom("203.0.113.200, 10.0.0.2", "198.51.100.8, 10.0.0.9")).toBe("198.51.100.8");
  });

  it("falls back to the last X-Forwarded-For entry when X-Client-IP is missing or malformed", () => {
    expect(checkoutIpFrom("203.0.113.200, 10.0.0.2", null)).toBe("10.0.0.2");
    expect(checkoutIpFrom("203.0.113.200, 10.0.0.2", "not-an-ip")).toBe("10.0.0.2");
    expect(checkoutIpFrom("203.0.113.200, 10.0.0.2", "fe80::1%eth0")).toBe("10.0.0.2");
    expect(checkoutIpFrom(null, null)).toBeUndefined();
  });
});

describe("clientIpFrom", () => {
  it("takes the address our proxy appended (the last one), not one the browser sent", () => {
    expect(clientIpFrom("1.2.3.4, 203.0.113.9")).toBe("203.0.113.9");
    expect(clientIpFrom(" 198.51.100.2 ")).toBe("198.51.100.2");
    expect(clientIpFrom("9.9.9.9, 1.2.3.4")).toBe("1.2.3.4");
  });

  it("accepts IPv6", () => {
    expect(clientIpFrom("2001:db8::1")).toBe("2001:db8::1");
  });

  it.each([
    null,
    "",
    "unknown",
    "999.1.1.1",
    "203.0.113.9:8080",
    "1.2.3.4, not-an-ip",
    ":::",
    "1::2::3",
    "abcd",
    "1.2.3.4,",
    "[2001:db8::1]:443",
    "1.2.3.4:5678",
    // Link-local addresses with an interface name are not client IPs Supabase expects.
    "fe80::1%eth0",
  ])(
    "ignores a missing or invalid address (%s)",
    (value) => {
      expect(clientIpFrom(value)).toBeUndefined();
    },
  );
});

describe("supabaseAuthCredentials", () => {
  it("forwards the student's IP with the auth secret key", () => {
    expect(supabaseAuthCredentials(PUBLISHABLE, SECRET, "203.0.113.9")).toEqual({
      key: SECRET,
      headers: { "sb-forwarded-for": "203.0.113.9" },
    });
  });

  it("keeps the publishable key when no secret key is configured", () => {
    expect(supabaseAuthCredentials(PUBLISHABLE, undefined, "203.0.113.9")).toEqual({
      key: PUBLISHABLE,
      headers: {},
    });
  });

  it("keeps the publishable key when there is no valid IP to forward", () => {
    expect(supabaseAuthCredentials(PUBLISHABLE, SECRET, undefined)).toEqual({
      key: PUBLISHABLE,
      headers: {},
    });
  });
});

describe("resolveAuthCredentials", () => {
  it("reads the auth secret key from the environment", () => {
    expect(
      resolveAuthCredentials(PUBLISHABLE, "203.0.113.9", { SUPABASE_AUTH_SECRET_KEY: SECRET }),
    ).toEqual({ key: SECRET, headers: { "sb-forwarded-for": "203.0.113.9" } });
  });

  it("falls back to the publishable key when the auth secret key is invalid", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    expect(
      resolveAuthCredentials(PUBLISHABLE, "203.0.113.9", {
        SUPABASE_AUTH_SECRET_KEY: "sb_publishable_wrong",
      }),
    ).toEqual({ key: PUBLISHABLE, headers: {} });
  });
});
