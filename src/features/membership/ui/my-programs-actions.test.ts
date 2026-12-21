import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
class Redirect extends Error {
  constructor(readonly target: string) {
    super(target);
  }
}
vi.mock("next/navigation", () => ({
  redirect: (target: string) => {
    throw new Redirect(target);
  },
}));
const createServerSupabase = vi.fn();
vi.mock("@/shared/infrastructure/supabase/server", () => ({ createServerSupabase }));

const { chooseProgramAction } = await import("./my-programs-actions");

beforeEach(() => {
  createServerSupabase.mockReset();
  createServerSupabase.mockRejectedValue(new Error("must not be reached"));
  vi.unstubAllEnvs();
});

describe("chooseProgramAction", () => {
  const form = new FormData();
  form.set("programId", "p-1");

  it("sends her to Today without touching anything while memberships are hidden", async () => {
    vi.stubEnv("MEMBERSHIPS_ENABLED", "");
    await expect(chooseProgramAction(form)).rejects.toMatchObject({ target: "/app" });
    expect(createServerSupabase).not.toHaveBeenCalled();
  });

  it("goes on to choose the program while memberships are enabled", async () => {
    vi.stubEnv("MEMBERSHIPS_ENABLED", "true");
    await expect(chooseProgramAction(form)).rejects.toThrow("must not be reached");
  });
});
