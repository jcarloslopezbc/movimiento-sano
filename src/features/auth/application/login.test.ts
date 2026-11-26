import { describe, expect, it } from "vitest";

import {
  requestLoginCode,
  resendReauthenticationCode,
  setPassword,
  signInWithPassword,
  verifyLinkToken,
  verifyLoginCode,
} from "./login";
import type { AuthGateway, GatewayOutcome } from "./ports";

function fakeGateway(
  outcome: GatewayOutcome = "ok",
  overrides: Partial<Record<keyof AuthGateway, GatewayOutcome>> = {},
) {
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
    async signInWithPassword(email, password) {
      calls.push(["signInWithPassword", email, password]);
      return outcome;
    },
    async updatePassword(password, code) {
      calls.push(code === undefined ? ["updatePassword", password] : ["updatePassword", password, code]);
      return overrides.updatePassword ?? outcome;
    },
    async sendReauthenticationCode() {
      calls.push(["sendReauthenticationCode"]);
      return overrides.sendReauthenticationCode ?? outcome;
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

describe("signInWithPassword", () => {
  it("signs in with the normalized email", async () => {
    const { gateway, calls } = fakeGateway();

    expect(await signInWithPassword(gateway, " Alumna@Example.com", "mi clave segura")).toEqual({
      status: "signed_in",
    });
    expect(calls).toEqual([["signInWithPassword", "alumna@example.com", "mi clave segura"]]);
  });

  // Wrong password, unknown email and an account without a password look the same.
  it.each(["invalid_token", "unknown_user"] as const)(
    "reports %s as invalid credentials",
    async (outcome) => {
      const { gateway } = fakeGateway(outcome);

      expect(await signInWithPassword(gateway, "alumna@example.com", "x")).toEqual({
        status: "invalid_credentials",
      });
    },
  );

  it("rejects an empty password without calling the gateway", async () => {
    const { gateway, calls } = fakeGateway();

    expect(await signInWithPassword(gateway, "alumna@example.com", "")).toEqual({
      status: "invalid_credentials",
    });
    expect(calls).toEqual([]);
  });

  it("rejects an invalid email without calling the gateway", async () => {
    const { gateway, calls } = fakeGateway();

    expect(await signInWithPassword(gateway, "no-es-correo", "x")).toEqual({
      status: "invalid_email",
    });
    expect(calls).toEqual([]);
  });

  it("reports rate limiting", async () => {
    const { gateway } = fakeGateway("rate_limited");

    expect(await signInWithPassword(gateway, "alumna@example.com", "x")).toEqual({
      status: "rate_limited",
    });
  });
});

describe("setPassword", () => {
  it("saves a valid password", async () => {
    const { gateway, calls } = fakeGateway();

    expect(await setPassword(gateway, "mi clave segura", "mi clave segura")).toEqual({
      status: "updated",
    });
    expect(calls).toEqual([["updatePassword", "mi clave segura"]]);
  });

  it("rejects a confirmation that does not match", async () => {
    const { gateway, calls } = fakeGateway();

    expect(await setPassword(gateway, "mi clave segura", "otra clave")).toEqual({
      status: "mismatch",
    });
    expect(calls).toEqual([]);
  });

  it.each([
    ["1234567", "too_short"],
    ["a".repeat(73), "too_long"],
  ] as const)("rejects %j as %s", async (password, status) => {
    const { gateway, calls } = fakeGateway();

    expect(await setPassword(gateway, password, password)).toEqual({ status });
    expect(calls).toEqual([]);
  });

  it("reports a password the server rejects as weak", async () => {
    const { gateway } = fakeGateway("weak_password");

    expect(await setPassword(gateway, "mi clave segura", "mi clave segura")).toEqual({
      status: "weak",
    });
  });

  it("reports an unavailable service", async () => {
    const { gateway } = fakeGateway("unavailable");

    expect(await setPassword(gateway, "mi clave segura", "mi clave segura")).toEqual({
      status: "unavailable",
    });
  });

  it("asks to sign in again when the session ended", async () => {
    const { gateway } = fakeGateway("session_expired");

    expect(await setPassword(gateway, "mi clave segura", "mi clave segura")).toEqual({
      status: "session_expired",
    });
  });
});

describe("setPassword with a reauthentication code", () => {
  it("emails a code when Supabase asks to reauthenticate (session older than 24 h)", async () => {
    const { gateway, calls } = fakeGateway("ok", { updatePassword: "reauthentication_needed" });

    expect(await setPassword(gateway, "mi clave segura", "mi clave segura")).toEqual({
      status: "code_required",
    });
    expect(calls).toEqual([["updatePassword", "mi clave segura"], ["sendReauthenticationCode"]]);
  });

  it("saves the password with the emailed code", async () => {
    const { gateway, calls } = fakeGateway();

    expect(await setPassword(gateway, "mi clave segura", "mi clave segura", " 123 456 ")).toEqual({
      status: "updated",
    });
    expect(calls).toEqual([["updatePassword", "mi clave segura", "123456"]]);
  });

  it("rejects a wrong or expired code", async () => {
    const { gateway } = fakeGateway("invalid_token");

    expect(await setPassword(gateway, "mi clave segura", "mi clave segura", "123456")).toEqual({
      status: "invalid_code",
    });
  });

  it("rejects a code that is not 6 digits without calling Supabase", async () => {
    const { gateway, calls } = fakeGateway();

    expect(await setPassword(gateway, "mi clave segura", "mi clave segura", "12ab")).toEqual({
      status: "invalid_code",
    });
    expect(calls).toEqual([]);
  });

  it("reports rate limiting when the code cannot be sent yet", async () => {
    const { gateway } = fakeGateway("ok", {
      updatePassword: "reauthentication_needed",
      sendReauthenticationCode: "rate_limited",
    });

    expect(await setPassword(gateway, "mi clave segura", "mi clave segura")).toEqual({
      status: "rate_limited",
    });
  });
});

describe("resendReauthenticationCode", () => {
  it.each([
    ["ok", "code_required"],
    ["rate_limited", "rate_limited"],
    ["unavailable", "unavailable"],
  ] as const)("maps %s to %s", async (outcome, status) => {
    const { gateway, calls } = fakeGateway(outcome);

    expect(await resendReauthenticationCode(gateway)).toEqual({ status });
    expect(calls).toEqual([["sendReauthenticationCode"]]);
  });
});
