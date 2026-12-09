import { describe, expect, it, vi } from "vitest";

import { checkHuman, needsHumanCheck } from "./human-check";
import type { HumanVerifier } from "./ports";

describe("needsHumanCheck", () => {
  it("asks for a token on every action that emails a code or tries a password", () => {
    for (const intent of ["send", "resend", "password-sign-in", "sign-up"]) expect(needsHumanCheck(intent)).toBe(true);
  });

  it("does not ask for one to enter the code or to switch steps", () => {
    for (const intent of ["verify", "change-email", "use-code", "use-password", ""]) expect(needsHumanCheck(intent)).toBe(false);
  });

  it("matches intents exactly: another spelling falls through to entering the code, which sends nothing", () => {
    expect(needsHumanCheck("Send")).toBe(false);
  });
});

describe("checkHuman", () => {
  it("passes without asking Cloudflare while Turnstile is not configured", async () => {
    expect(await checkHuman(null, "", "203.0.113.7")).toBe("ok");
  });

  it("refuses a missing token without asking Cloudflare", async () => {
    const verify = vi.fn<HumanVerifier["verify"]>(async () => "ok");
    expect(await checkHuman({ verify }, "   ", "203.0.113.7")).toBe("failed");
    expect(verify).not.toHaveBeenCalled();
  });

  it("asks Cloudflare with the token and the visitor's IP", async () => {
    const verify = vi.fn<HumanVerifier["verify"]>(async () => "ok");
    expect(await checkHuman({ verify }, "tok", "203.0.113.7")).toBe("ok");
    expect(verify).toHaveBeenCalledWith("tok", "203.0.113.7");
    for (const answer of ["failed", "unavailable"] as const) {
      expect(await checkHuman({ verify: vi.fn(async () => answer) }, "tok", undefined)).toBe(answer);
    }
  });
});
