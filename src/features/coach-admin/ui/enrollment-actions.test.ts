import { describe, expect, it, vi } from "vitest";

// The notices fire after the enrollment insert succeeded (push-notifications T4): the supabase
// fake scripts the lookup and the insert, and the test asserts what was notified after it.
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(async () => {}) }));

const mocks = vi.hoisted(() => ({
  sendNotification: vi.fn(async () => {}),
  sendStaffNotification: vi.fn(async () => {}),
  insertResult: { data: { id: "enroll-9" } as unknown, error: null as unknown },
  staffLookup: { data: [{ user_id: "user-1" }] as unknown, error: null as unknown },
}));

vi.mock("@/features/profiles/ui/require-staff", () => ({ requireStaff: vi.fn(async () => {}) }));
vi.mock("@/features/notifications/infrastructure/server-notifications", () => ({
  sendNotification: mocks.sendNotification,
  sendStaffNotification: mocks.sendStaffNotification,
}));
vi.mock("@/shared/infrastructure/supabase/server", () => ({
  createServerSupabase: vi.fn(async () => ({
    rpc: (name: string) => (name === "find_user_by_email" ? mocks.staffLookup : { data: null, error: null }),
    from: (table: string) => {
      if (table === "enrollments") {
        return {
          insert: () => ({ select: () => ({ single: async () => mocks.insertResult }) }),
        };
      }
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "eq"]) chain[method] = () => chain;
      chain.maybeSingle = async () => ({ data: table === "programs" ? { title: "Programa Uno" } : null, error: null });
      return chain;
    },
  })),
}));

const { grantEnrollmentAction } = await import("./enrollment-actions");

function formData(overrides: Record<string, string> = {}): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries({ email: "ANA@Correo.com", programId: "11111111-1111-1111-1111-111111111111", scope: "whole", blockFrom: "", blockTo: "", startsOn: "2027-01-10", endsOn: "", ...overrides })) {
    form.append(name, value);
  }
  return form;
}

describe("grantEnrollmentAction — notices", () => {
  it("notifies staff of the enrollment and the student of her access, keyed by the enrollment", async () => {
    await grantEnrollmentAction({ status: "idle" }, formData());
    expect(mocks.sendStaffNotification).toHaveBeenCalledTimes(1);
    expect(mocks.sendStaffNotification).toHaveBeenCalledWith({
      kind: "staff.enrollment",
      data: { student: "ana@correo.com", program: "Programa Uno" },
      dedupKey: "enrollment:enroll-9",
    });
    expect(mocks.sendNotification).toHaveBeenCalledTimes(1);
    expect(mocks.sendNotification).toHaveBeenCalledWith({
      kind: "student.enrollment_granted",
      data: { program: "Programa Uno" },
      recipients: ["user-1"],
      dedupKey: "enrollment-grant:enroll-9",
    });
  });

  it("sends nothing when the insert fails, the program is gone or no account matches the email", async () => {
    mocks.insertResult.error = { code: "23503" };
    await grantEnrollmentAction({ status: "idle" }, formData());
    expect(mocks.sendStaffNotification).not.toHaveBeenCalled();
    expect(mocks.sendNotification).not.toHaveBeenCalled();

    mocks.insertResult.error = null;
    mocks.staffLookup.data = [];
    await grantEnrollmentAction({ status: "idle" }, formData());
    expect(mocks.sendStaffNotification).not.toHaveBeenCalled();
  });
});
