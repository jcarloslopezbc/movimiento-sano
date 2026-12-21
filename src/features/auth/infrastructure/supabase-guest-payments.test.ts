import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const clients = vi.hoisted(() => ({ session: { rpc: vi.fn() } }));
vi.mock("@/shared/infrastructure/supabase/server", () => ({ createServerSupabase: vi.fn(async () => clients.session) }));

const { claimGuestPayments, claimGuestPaymentsAfterSignIn } = await import("./supabase-guest-payments");

describe("claimGuestPayments", () => {
  it("calls claim_guest_payments with the user's session client", async () => {
    clients.session.rpc.mockResolvedValueOnce({ data: 2, error: null });
    await expect(claimGuestPayments(clients.session as never)).resolves.toBeUndefined();
    expect(clients.session.rpc).toHaveBeenCalledWith("claim_guest_payments");
  });

  it("logs a database refusal without failing the sign-in", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    clients.session.rpc.mockResolvedValueOnce({ data: null, error: { message: "function missing" } });
    await expect(claimGuestPayments(clients.session as never)).resolves.toBeUndefined();
    expect(log).toHaveBeenCalled();
  });

  it("logs a thrown failure without failing the sign-in", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    clients.session.rpc.mockRejectedValueOnce(new Error("db down"));
    await expect(claimGuestPayments(clients.session as never)).resolves.toBeUndefined();
    expect(log).toHaveBeenCalled();
  });
});

describe("claimGuestPaymentsAfterSignIn", () => {
  it("claims with the server session client", async () => {
    clients.session.rpc.mockResolvedValueOnce({ data: 1, error: null });
    await expect(claimGuestPaymentsAfterSignIn()).resolves.toBeUndefined();
    expect(clients.session.rpc).toHaveBeenCalledWith("claim_guest_payments");
  });

  it("never fails even when the session client cannot be built", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { createServerSupabase } = await import("@/shared/infrastructure/supabase/server");
    vi.mocked(createServerSupabase).mockRejectedValueOnce(new Error("no env"));
    await expect(claimGuestPaymentsAfterSignIn()).resolves.toBeUndefined();
    expect(log).toHaveBeenCalled();
  });
});
