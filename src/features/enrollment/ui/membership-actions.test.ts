import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const createServerSupabase = vi.fn();
vi.mock("@/shared/infrastructure/supabase/server", () => ({ createServerSupabase }));
class Redirect extends Error {}
vi.mock("next/navigation", () => ({
  redirect: (target: string) => {
    throw new Redirect(target);
  },
}));

const { payMembershipByCardFormAction, requestMembershipTransferFormAction, subscribeToMembershipFormAction } = await import("./membership-actions");

const UNAVAILABLE = "Las membresías no están disponibles por ahora.";

beforeEach(() => {
  createServerSupabase.mockReset();
  createServerSupabase.mockRejectedValue(new Error("must not be reached"));
  vi.unstubAllEnvs();
});

describe("membership purchase actions while memberships are hidden", () => {
  const form = new FormData();
  form.set("priceId", "price-1");

  it.each([
    ["card", payMembershipByCardFormAction],
    ["subscription", subscribeToMembershipFormAction],
    ["transfer", requestMembershipTransferFormAction],
  ] as const)("refuses %s before touching anything", async (_name, action) => {
    vi.stubEnv("MEMBERSHIPS_ENABLED", "");
    expect(await action({}, form)).toEqual({ message: UNAVAILABLE });
    expect(createServerSupabase).not.toHaveBeenCalled();
  });
});

describe("membership purchase actions while memberships are enabled", () => {
  it.each([
    ["transfer", requestMembershipTransferFormAction],
  ] as const)("%s goes on to the purchase flow", async (_name, action) => {
    vi.stubEnv("MEMBERSHIPS_ENABLED", "true");
    await expect(action({}, new FormData())).rejects.toThrow("must not be reached");
    expect(createServerSupabase).toHaveBeenCalled();
  });

  it.each([
    ["card", payMembershipByCardFormAction],
    ["subscription", subscribeToMembershipFormAction],
  ] as const)("%s goes on to the purchase flow", async (_name, action) => {
    vi.stubEnv("MEMBERSHIPS_ENABLED", "true");
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
    vi.stubEnv("APP_URL", "http://localhost:3000");
    await expect(action({}, new FormData())).rejects.toThrow("must not be reached");
    expect(createServerSupabase).toHaveBeenCalled();
  });
});
