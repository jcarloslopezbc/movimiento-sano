import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const clients = vi.hoisted(() => ({
  auth: {
    auth: {
      verifyOtp: vi.fn(async () => ({ error: null as { code?: string; status?: number; message?: string } | null })),
      signInWithPassword: vi.fn(async () => ({ error: null })),
    },
  },
  session: { rpc: vi.fn(async () => ({ data: 0, error: null })) },
}));

vi.mock("@/shared/infrastructure/supabase/server", () => ({
  createAuthServerSupabase: vi.fn(async () => clients.auth),
  createServerSupabase: vi.fn(async () => clients.session),
}));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => ({ get: () => null })) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));

const { loginAction } = await import("./actions");

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};

describe("loginAction claims the guest payments of the account (odd/tasks/app-launch-sale.md T3)", () => {
  it("claims after a successful login code, before the redirect", async () => {
    await expect(
      loginAction({ step: "code", email: "" }, form({ intent: "verify", email: "ana@correo.com", code: "123456", next: "/app" })),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(clients.session.rpc).toHaveBeenCalledWith("claim_guest_payments");
  });

  it("claims after a successful password sign-in, before the redirect", async () => {
    clients.session.rpc.mockClear();
    await expect(
      loginAction({ step: "password", email: "" }, form({ intent: "password-sign-in", email: "ana@correo.com", password: "contrasena-segura", next: "/app" })),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(clients.session.rpc).toHaveBeenCalledWith("claim_guest_payments");
  });

  it("does not claim when the code is wrong", async () => {
    clients.session.rpc.mockClear();
    clients.auth.auth.verifyOtp.mockResolvedValueOnce({ error: { code: "otp_expired", status: 403 } });
    const state = await loginAction({ step: "code", email: "" }, form({ intent: "verify", email: "ana@correo.com", code: "999999" }));
    expect(state).toEqual({ step: "code", email: "ana@correo.com", error: expect.any(String) });
    expect(clients.session.rpc).not.toHaveBeenCalled();
  });
});
