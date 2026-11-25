import { describe, expect, it } from "vitest";

import { requestLoginCode, verifyLinkToken, verifyLoginCode } from "./login";
import type { AuthGateway, GatewayOutcome } from "./ports";

function fakeGateway(outcome: GatewayOutcome = "ok") {
  const calls: Array<[string, ...string[]]> = [];
  const gateway: AuthGateway = {
    async sendLoginCode(email) {
      calls.push(["sendLoginCode", email]);
      return outcome;
    },
    async verifyLoginCode(email, code) {
      calls.push(["verifyLoginCode", email, code]);
      return outcome;
    },
    async verifyLinkToken(tokenHash) {
      calls.push(["verifyLinkToken", tokenHash]);
      return outcome;
    },
  };
  return { gateway, calls };
}

describe("requestLoginCode", () => {
  it("sends the code to the normalized email", async () => {
    const { gateway, calls } = fakeGateway();

    const result = await requestLoginCode(gateway, " Alumna@Example.com ");

    expect(result).toEqual({ status: "sent", email: "alumna@example.com" });
    expect(calls).toEqual([["sendLoginCode", "alumna@example.com"]]);
  });

  it("answers the same for an email without an account", async () => {
    const { gateway } = fakeGateway("unknown_user");

    expect(await requestLoginCode(gateway, "nadie@example.com")).toEqual({
      status: "sent",
      email: "nadie@example.com",
    });
  });

  it("rejects an invalid email without calling the gateway", async () => {
    const { gateway, calls } = fakeGateway();

    expect(await requestLoginCode(gateway, "no-es-correo")).toEqual({
      status: "invalid_email",
    });
    expect(calls).toEqual([]);
  });

  // Supabase throttles only existing accounts (unknown emails fail earlier), so a
  // distinct "rate limited" answer would reveal who has an account.
  it("answers rate limiting exactly like a sent code", async () => {
    const throttled = await requestLoginCode(fakeGateway("rate_limited").gateway, "alumna@example.com");
    const unknown = await requestLoginCode(fakeGateway("unknown_user").gateway, "alumna@example.com");

    expect(throttled).toEqual({ status: "sent", email: "alumna@example.com" });
    expect(throttled).toEqual(unknown);
  });

  it("reports an unavailable service", async () => {
    const { gateway } = fakeGateway("unavailable");

    expect(await requestLoginCode(gateway, "alumna@example.com")).toEqual({
      status: "unavailable",
    });
  });
});

describe("verifyLoginCode", () => {
  it("signs in with a valid code", async () => {
    const { gateway, calls } = fakeGateway();

    expect(await verifyLoginCode(gateway, "Alumna@example.com", "123 456")).toEqual({
      status: "signed_in",
    });
    expect(calls).toEqual([["verifyLoginCode", "alumna@example.com", "123456"]]);
  });

  it("rejects a malformed code without calling the gateway", async () => {
    const { gateway, calls } = fakeGateway();

    expect(await verifyLoginCode(gateway, "alumna@example.com", "12")).toEqual({
      status: "invalid_code",
    });
    expect(calls).toEqual([]);
  });

  it.each(["invalid_token", "unknown_user"] as const)(
    "reports %s as an invalid code",
    async (outcome) => {
      const { gateway } = fakeGateway(outcome);

      expect(await verifyLoginCode(gateway, "alumna@example.com", "123456")).toEqual({
        status: "invalid_code",
      });
    },
  );

  it("reports rate limiting", async () => {
    const { gateway } = fakeGateway("rate_limited");

    expect(await verifyLoginCode(gateway, "alumna@example.com", "123456")).toEqual({
      status: "rate_limited",
    });
  });
});

describe("verifyLinkToken", () => {
  it("signs in with the token from the email link", async () => {
    const { gateway, calls } = fakeGateway();

    expect(await verifyLinkToken(gateway, "hash-123")).toEqual({ status: "signed_in" });
    expect(calls).toEqual([["verifyLinkToken", "hash-123"]]);
  });

  it.each([null, ""])("rejects a missing token %j", async (tokenHash) => {
    const { gateway, calls } = fakeGateway();

    expect(await verifyLinkToken(gateway, tokenHash)).toEqual({ status: "invalid_link" });
    expect(calls).toEqual([]);
  });

  it("rejects an expired or used link", async () => {
    const { gateway } = fakeGateway("invalid_token");

    expect(await verifyLinkToken(gateway, "hash-123")).toEqual({ status: "invalid_link" });
  });
});
