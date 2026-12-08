import { describe, expect, it } from "vitest";

import type { AccountRegistry, AccountOutcome, AuthGateway, GatewayOutcome } from "./ports";
import { requestSignUpCode } from "./sign-up";

function fakes(account: AccountOutcome = "created", send: GatewayOutcome = "ok") {
  const calls: string[][] = [];
  const registry: AccountRegistry = {
    async createAccount(email, name) {
      calls.push(["createAccount", email, name]);
      return account;
    },
  };
  const gateway = {
    async sendLoginCode(email: string) {
      calls.push(["sendLoginCode", email]);
      return send;
    },
  } as unknown as AuthGateway;
  return { registry, gateway, calls };
}

describe("requestSignUpCode", () => {
  it("creates the account and emails the login code", async () => {
    const { registry, gateway, calls } = fakes();
    expect(await requestSignUpCode(registry, gateway, "  Ana López ", " Ana@Correo.com ")).toEqual({ status: "sent", email: "ana@correo.com" });
    expect(calls).toEqual([
      ["createAccount", "ana@correo.com", "Ana López"],
      ["sendLoginCode", "ana@correo.com"],
    ]);
  });

  it("answers an email that already has an account exactly like a new one, and just sends the code", async () => {
    const { registry, gateway, calls } = fakes("exists");
    expect(await requestSignUpCode(registry, gateway, "Ana", "ana@correo.com")).toEqual({ status: "sent", email: "ana@correo.com" });
    expect(calls.at(-1)).toEqual(["sendLoginCode", "ana@correo.com"]);
  });

  it("answers a throttled code as sent, like the login form", async () => {
    const { registry, gateway } = fakes("created", "rate_limited");
    expect(await requestSignUpCode(registry, gateway, "Ana", "ana@correo.com")).toEqual({ status: "sent", email: "ana@correo.com" });
  });

  it("rejects a missing name or a bad email without creating anything", async () => {
    const { registry, gateway, calls } = fakes();
    expect(await requestSignUpCode(registry, gateway, "   ", "ana@correo.com")).toEqual({ status: "invalid_name" });
    expect(await requestSignUpCode(registry, gateway, "x".repeat(81), "ana@correo.com")).toEqual({ status: "invalid_name" });
    expect(await requestSignUpCode(registry, gateway, "Ana", "ana@")).toEqual({ status: "invalid_email" });
    expect(calls).toEqual([]);
  });

  it("reports an unavailable server without sending a code", async () => {
    const { registry, gateway, calls } = fakes("unavailable");
    expect(await requestSignUpCode(registry, gateway, "Ana", "ana@correo.com")).toEqual({ status: "unavailable" });
    expect(calls).toEqual([["createAccount", "ana@correo.com", "Ana"]]);
    const failingSend = fakes("created", "unavailable");
    expect(await requestSignUpCode(failingSend.registry, failingSend.gateway, "Ana", "ana@correo.com")).toEqual({ status: "unavailable" });
  });
});
