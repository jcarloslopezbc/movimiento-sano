import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// next/navigation's redirect throws to stop rendering; the mock does the same so the
// tests can read where it was sent.
class Redirect extends Error {
  constructor(readonly target: string) {
    super(`redirect ${target}`);
  }
}
vi.mock("next/navigation", () => ({
  redirect: (target: string) => {
    throw new Redirect(target);
  },
}));

const getClaims = vi.fn();
const maybeSingle = vi.fn();
vi.mock("@/shared/infrastructure/supabase/server", () => ({
  createServerSupabase: async () => ({
    auth: { getClaims },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }),
  }),
}));

const { requireStaff } = await import("./require-staff");

function signedIn() {
  getClaims.mockResolvedValue({ data: { claims: { sub: "user-1", email: "coach@example.com" } } });
}

async function redirectTarget(): Promise<string> {
  const error = await requireStaff().then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(Redirect);
  return (error as Redirect).target;
}

describe("requireStaff", () => {
  beforeEach(() => {
    getClaims.mockReset();
    maybeSingle.mockReset();
  });

  it.each(["coach", "admin"])("lets a %s through with their email", async (role) => {
    signedIn();
    maybeSingle.mockResolvedValue({ data: { role }, error: null });

    await expect(requireStaff()).resolves.toEqual({ email: "coach@example.com", role });
  });

  it("sends a student to the app", async () => {
    signedIn();
    maybeSingle.mockResolvedValue({ data: { role: "student" }, error: null });

    expect(await redirectTarget()).toBe("/app");
  });

  it("sends a user without a profile to the app", async () => {
    signedIn();
    maybeSingle.mockResolvedValue({ data: null, error: null });

    expect(await redirectTarget()).toBe("/app");
  });

  it("sends a visitor without valid claims to login", async () => {
    getClaims.mockResolvedValue({ data: null, error: new Error("invalid JWT") });

    expect(await redirectTarget()).toBe("/login");
  });

  it("sends a visitor without a session (no claims, no error) to login", async () => {
    getClaims.mockResolvedValue({ data: null, error: null });

    expect(await redirectTarget()).toBe("/login");
  });

  it("fails loudly when the profile cannot be read, instead of letting anyone in", async () => {
    signedIn();
    maybeSingle.mockResolvedValue({ data: null, error: { message: "connection refused" } });

    await expect(requireStaff()).rejects.toThrow("Could not read the profile role: connection refused");
  });
});
