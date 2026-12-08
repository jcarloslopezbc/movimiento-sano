import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// next/navigation's redirect throws to stop rendering; the mock does the same.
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
const role = vi.fn();
const enrollments = vi.fn();
const answers = vi.fn();
vi.mock("@/shared/infrastructure/supabase/server", () => ({
  createServerSupabase: async () => ({
    auth: { getClaims },
    from: (table: string) => ({
      select: () => ({
        eq: () => {
          if (table === "profiles") return { maybeSingle: role };
          if (table === "enrollments") return { limit: enrollments };
          return { maybeSingle: answers };
        },
      }),
    }),
  }),
}));

const { canAnswerOnboarding, requireOnboarded } = await import("./require-onboarded");

function student({ enrolled, answered }: { enrolled: boolean; answered: boolean }) {
  getClaims.mockResolvedValue({ data: { claims: { sub: "user-1" } } });
  role.mockResolvedValue({ data: { role: "student" }, error: null });
  enrollments.mockResolvedValue({ data: enrolled ? [{ id: "e-1" }] : [], error: null });
  answers.mockResolvedValue({ data: answered ? { user_id: "user-1" } : null, error: null });
}

async function outcome(): Promise<string> {
  return requireOnboarded().then(
    () => "through",
    (caught: unknown) => {
      if (caught instanceof Redirect) return caught.target;
      throw caught;
    },
  );
}

describe("requireOnboarded", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("sends a student with an enrollment and no answers to the onboarding", async () => {
    student({ enrolled: true, answered: false });
    expect(await outcome()).toBe("/app/onboarding");
  });

  it("lets through a student without an enrollment, or who already answered", async () => {
    student({ enrolled: false, answered: false });
    expect(await outcome()).toBe("through");
    student({ enrolled: true, answered: true });
    expect(await outcome()).toBe("through");
  });

  it("lets staff through without reading enrollments", async () => {
    student({ enrolled: true, answered: false });
    role.mockResolvedValue({ data: { role: "coach" }, error: null });
    expect(await outcome()).toBe("through");
    expect(enrollments).not.toHaveBeenCalled();
  });

  it("sends a visitor without a session to login", async () => {
    getClaims.mockResolvedValue({ data: null, error: null });
    expect(await outcome()).toBe("/login");
  });

  it("fails loudly when the status cannot be read, instead of skipping the onboarding", async () => {
    student({ enrolled: true, answered: false });
    enrollments.mockResolvedValue({ data: null, error: { message: "connection refused" } });
    await expect(requireOnboarded()).rejects.toThrow("Could not read the enrollments: connection refused");
  });
});

// The questionnaire page: who may answer it. Staff are never sent there, but staff with an
// enrollment (testing the student app) may answer it, or Today could never show them a routine.
describe("canAnswerOnboarding", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("lets a student with an enrollment and no answers answer it", async () => {
    student({ enrolled: true, answered: false });
    expect(await canAnswerOnboarding()).toBe(true);
  });

  it("lets staff with an enrollment and no answers answer it", async () => {
    student({ enrolled: true, answered: false });
    role.mockResolvedValue({ data: { role: "coach" }, error: null });
    expect(await canAnswerOnboarding()).toBe(true);
  });

  it("does not let anyone answer it without an enrollment or twice", async () => {
    student({ enrolled: false, answered: false });
    expect(await canAnswerOnboarding()).toBe(false);
    student({ enrolled: true, answered: true });
    expect(await canAnswerOnboarding()).toBe(false);
    role.mockResolvedValue({ data: { role: "coach" }, error: null });
    expect(await canAnswerOnboarding()).toBe(false);
  });

  it("sends a visitor without a session to login", async () => {
    getClaims.mockResolvedValue({ data: null, error: null });
    await expect(canAnswerOnboarding()).rejects.toMatchObject({ target: "/login" });
  });
});
