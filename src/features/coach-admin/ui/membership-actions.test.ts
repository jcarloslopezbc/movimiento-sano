import { describe, expect, it, vi } from "vitest";

// The notices fire after the confirm/reject RPC succeeded (push-notifications T4): the supabase
// fake scripts the membership payment row the RPC returns, and the test asserts what followed.
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(async () => {}) }));
vi.mock("next/navigation", () => ({ redirect: vi.fn((url: string) => { throw new Error(`redirect ${url}`); }) }));

const mocks = vi.hoisted(() => ({
  sendNotification: vi.fn(async () => {}),
  sendStaffNotification: vi.fn(async () => {}),
  rpcResult: { data: null as unknown, error: null as unknown },
}));

vi.mock("@/features/profiles/ui/require-staff", () => ({ requireStaff: vi.fn(async () => {}) }));
vi.mock("@/features/notifications/infrastructure/server-notifications", () => ({
  sendNotification: mocks.sendNotification,
  sendStaffNotification: mocks.sendStaffNotification,
}));
vi.mock("@/shared/infrastructure/supabase/server", () => ({
  createServerSupabase: vi.fn(async () => ({
    rpc: (name: string, args: Record<string, unknown>) => {
      if (name === "user_emails") {
        return { data: (args.ids as string[]).map((user_id) => ({ user_id, email: "ana@correo.com" })), error: null };
      }
      return mocks.rpcResult;
    },
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "eq"]) chain[method] = () => chain;
      chain.maybeSingle = async () => ({ data: table === "membership_plans" ? { title: "Membresía Completa" } : null, error: null });
      return chain;
    },
  })),
}));

const { confirmMembershipTransferAction, rejectMembershipTransferAction } = await import("./membership-actions");

const PAYMENT = "11111111-1111-1111-1111-111111111111";

function confirmedRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { id: "mpay-9", status: "paid", user_id: "user-1", plan_id: "plan-1", provider_ref: "MS-ABCD1234", amount_mxn: "299.50", ...overrides };
}

describe("membership transfer server actions — notices", () => {
  it("notifies staff of the sale and the buyer of her confirmed payment, named by the plan", async () => {
    mocks.rpcResult.data = confirmedRow();
    await confirmMembershipTransferAction(PAYMENT);
    expect(mocks.sendStaffNotification).toHaveBeenCalledTimes(1);
    expect(mocks.sendStaffNotification).toHaveBeenCalledWith({
      kind: "staff.sale",
      data: { program: "Membresía Completa", amount: "$299.50", email: "ana@correo.com" },
      dedupKey: "sale:mpay-9",
    });
    expect(mocks.sendNotification).toHaveBeenCalledTimes(1);
    expect(mocks.sendNotification).toHaveBeenCalledWith({
      kind: "student.payment_confirmed",
      data: { program: "Membresía Completa" },
      recipients: ["user-1"],
      dedupKey: "payment-confirmed:mpay-9",
    });
  });

  it("tells the student her membership transfer was rejected", async () => {
    mocks.rpcResult.data = confirmedRow({ status: "failed" });
    await rejectMembershipTransferAction(PAYMENT);
    expect(mocks.sendNotification).toHaveBeenCalledTimes(1);
    expect(mocks.sendNotification).toHaveBeenCalledWith({
      kind: "student.payment_rejected",
      data: { reference: "MS-ABCD1234" },
      recipients: ["user-1"],
      dedupKey: "payment-rejected:mpay-9",
    });
    expect(mocks.sendStaffNotification).not.toHaveBeenCalled();
  });

  it("sends nothing when the database refused the action", async () => {
    mocks.rpcResult.data = null;
    mocks.rpcResult.error = { code: "P0002" };
    await confirmMembershipTransferAction(PAYMENT);
    await rejectMembershipTransferAction(PAYMENT);
    expect(mocks.sendStaffNotification).not.toHaveBeenCalled();
    expect(mocks.sendNotification).not.toHaveBeenCalled();
  });
});
