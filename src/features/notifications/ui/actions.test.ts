import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const clients = vi.hoisted(() => ({
  session: {
    rpc: vi.fn(async (): Promise<{
      data: unknown;
      error: { message: string; code: string } | null;
    }> => ({ data: null, error: null })),
    auth: {
      getClaims: vi.fn(async () => ({ data: null })),
      signOut: vi.fn(async () => ({ error: null })),
    },
  },
}));

const revalidatePath = vi.hoisted(() => vi.fn());

vi.mock("@/shared/infrastructure/supabase/server", () => ({
  createServerSupabase: vi.fn(async () => clients.session),
}));
vi.mock("@/shared/infrastructure/supabase/service", () => ({ createServiceSupabase: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => ({ get: () => null })) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));
vi.mock("@/features/profiles/infrastructure/supabase-profile-reader", () => ({
  readOwnRole: vi.fn(async () => "student"),
}));
vi.mock("../infrastructure/server-notifications", () => ({ sendNotification: vi.fn() }));
vi.mock("@/features/auth/infrastructure/supabase-account-registry", () => ({
  createSupabaseAccountRegistry: vi.fn(),
}));
vi.mock("@/features/auth/infrastructure/supabase-auth-gateway", () => ({
  createSupabaseAuthGateway: vi.fn(),
}));
vi.mock("@/features/auth/infrastructure/supabase-guest-payments", () => ({
  claimGuestPaymentsAfterSignIn: vi.fn(),
}));
vi.mock("@/features/auth/infrastructure/cloudflare-turnstile", () => ({
  createTurnstileVerifier: vi.fn(),
  readTurnstileEnv: vi.fn(() => null),
}));

const { markNotificationReadAction, markAllNotificationsReadAction } = await import("./actions");
const { signOutAction } = await import("@/features/auth/ui/actions");
const { reportRpcFailure } = await import("./rpc-failure");

// Supabase answers failures in `{ error }`, not as rejected promises (push-notifications T11,
// T3 R3-003/R3-006): the mark-read actions and the sign-out cleanup used to swallow them. They
// must check the field, log it and never throw into the UI or block the sign-out.
describe("notice RPC failures are reported, never thrown", () => {
  let consoleError: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    clients.session.rpc.mockReset().mockResolvedValue({ data: null, error: null });
    clients.session.auth.signOut.mockReset().mockResolvedValue({ error: null });
    revalidatePath.mockReset();
    consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("markNotificationReadAction logs an RPC error field and still refreshes the inbox", async () => {
    const failure = { message: "row not found", code: "P0002" };
    clients.session.rpc.mockResolvedValueOnce({ data: null, error: failure });

    await expect(
      markNotificationReadAction("0b9e6c40-1c2d-4e3f-8a90-b1c2d3e4f5a6"),
    ).resolves.toBeUndefined();

    expect(clients.session.rpc).toHaveBeenCalledWith("mark_notification_read", {
      p_id: "0b9e6c40-1c2d-4e3f-8a90-b1c2d3e4f5a6",
    });
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(String(consoleError.mock.calls[0]?.[0])).toContain("marcar");
    expect(consoleError.mock.calls[0]?.[1]).toBe(failure);
    expect(revalidatePath).toHaveBeenCalledWith("/app/avisos");
    expect(revalidatePath).toHaveBeenCalledWith("/admin/avisos");
  });

  it("markNotificationReadAction does not log on success", async () => {
    await markNotificationReadAction("0b9e6c40-1c2d-4e3f-8a90-b1c2d3e4f5a6");
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("markNotificationReadAction rejects an id that is not a UUID without calling the RPC", async () => {
    await markNotificationReadAction("not-a-uuid");
    expect(clients.session.rpc).not.toHaveBeenCalled();
  });

  it("markAllNotificationsReadAction logs an RPC error field and still refreshes the inbox", async () => {
    const failure = { message: "permission denied", code: "42501" };
    clients.session.rpc.mockResolvedValueOnce({ data: null, error: failure });

    await expect(markAllNotificationsReadAction()).resolves.toBeUndefined();

    expect(clients.session.rpc).toHaveBeenCalledWith("mark_all_notifications_read");
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(String(consoleError.mock.calls[0]?.[0])).toContain("marcar");
    expect(consoleError.mock.calls[0]?.[1]).toBe(failure);
    expect(revalidatePath).toHaveBeenCalledWith("/app/avisos");
    expect(revalidatePath).toHaveBeenCalledWith("/admin/avisos");
  });

  it("signOutAction logs an RPC error field from the push-subscription cleanup and still signs out", async () => {
    const failure = { message: "permission denied", code: "42501" };
    clients.session.rpc.mockResolvedValueOnce({ data: null, error: failure });

    await expect(signOutAction()).rejects.toThrow("NEXT_REDIRECT /login");

    expect(clients.session.rpc).toHaveBeenCalledWith("delete_my_push_subscriptions");
    expect(consoleError).toHaveBeenCalledWith("Could not delete her push subscriptions", failure);
    expect(clients.session.auth.signOut).toHaveBeenCalledWith();
  });

  it("signOutAction still signs out when the cleanup RPC rejects", async () => {
    clients.session.rpc.mockRejectedValueOnce(new Error("network down"));

    await expect(signOutAction()).rejects.toThrow("NEXT_REDIRECT /login");

    expect(consoleError).toHaveBeenCalledWith("Could not delete her push subscriptions", expect.any(Error));
    expect(clients.session.auth.signOut).toHaveBeenCalledWith();
  });
});

describe("reportRpcFailure", () => {
  it("logs the context first and the Supabase error object second", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = { message: "boom", code: "XX000" };
    reportRpcFailure("Could not mark the notice read", failure);
    expect(spy).toHaveBeenCalledWith("Could not mark the notice read", failure);
    spy.mockRestore();
  });
});
