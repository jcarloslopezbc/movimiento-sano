import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const createServerSupabase = vi.fn();
vi.mock("@/shared/infrastructure/supabase/server", () => ({ createServerSupabase }));

const { setAutoRenewFormAction } = await import("./membership-actions");

beforeEach(() => {
  createServerSupabase.mockReset();
  createServerSupabase.mockRejectedValue(new Error("must not be reached"));
  vi.unstubAllEnvs();
});

describe("setAutoRenewFormAction", () => {
  const form = new FormData();
  form.set("membershipId", "m-1");

  it("refuses while memberships are hidden, before touching anything", async () => {
    vi.stubEnv("MEMBERSHIPS_ENABLED", "false");
    expect(await setAutoRenewFormAction({}, form)).toEqual({ message: "Las membresías no están disponibles por ahora." });
    expect(createServerSupabase).not.toHaveBeenCalled();
  });

  it("goes on to the switch while memberships are enabled", async () => {
    vi.stubEnv("MEMBERSHIPS_ENABLED", "true");
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
    await expect(setAutoRenewFormAction({}, form)).rejects.toThrow("must not be reached");
  });
});
