import { describe, expect, it, vi } from "vitest";

// The notices fire after the confirm/reject RPC succeeded (push-notifications T4): the supabase
// fake scripts the payment row the RPC returns, and the test asserts what was notified after it.
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(async () => {}) }));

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
      chain.maybeSingle = async () => ({ data: table === "programs" ? { title: "Programa Uno" } : null, error: null });
      return chain;
    },
  })),
}));

const { confirmTransferAction, rejectTransferAction } = await import("./payment-actions");

const PAYMENT = "11111111-1111-1111-1111-111111111111";

function confirmedRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { id: "pay-9", status: "paid", user_id: "user-1", email: null, program_id: "program-1", provider_session_id: "MS-ABCD1234", amount_mxn: "899.00", ...overrides };
}

describe("payment server actions — notices", () => {
  it("notifies staff of the sale and the buyer of her confirmed payment", async () => {
    mocks.rpcResult.data = confirmedRow();
    await confirmTransferAction(PAYMENT);
    expect(mocks.sendStaffNotification).toHaveBeenCalledTimes(1);
    expect(mocks.sendStaffNotification).toHaveBeenCalledWith({
      kind: "staff.sale",
      data: { program: "Programa Uno", amount: "$899.00", email: "ana@correo.com" },
      dedupKey: "sale:pay-9",
    });
    expect(mocks.sendNotification).toHaveBeenCalledTimes(1);
    expect(mocks.sendNotification).toHaveBeenCalledWith({
      kind: "student.payment_confirmed",
      data: { program: "Programa Uno" },
      recipients: ["user-1"],
      dedupKey: "payment-confirmed:pay-9",
    });
  });

  it("labels a confirmed guest transfer like the payments screen does, without a student notice", async () => {
    mocks.rpcResult.data = confirmedRow({ user_id: null, email: "ana@correo.com" });
    await confirmTransferAction(PAYMENT);
    expect(mocks.sendStaffNotification).toHaveBeenCalledWith({
      kind: "staff.sale",
      data: { program: "Programa Uno", amount: "$899.00", email: "ana@correo.com (Invitada sin cuenta)" },
      dedupKey: "sale:pay-9",
    });
    expect(mocks.sendNotification).not.toHaveBeenCalled();
  });

  it("tells the student her transfer was rejected, only when the payment has an account", async () => {
    mocks.rpcResult.data = confirmedRow({ status: "failed" });
    await rejectTransferAction(PAYMENT);
    expect(mocks.sendNotification).toHaveBeenCalledTimes(1);
    expect(mocks.sendNotification).toHaveBeenCalledWith({
      kind: "student.payment_rejected",
      data: { reference: "MS-ABCD1234" },
      recipients: ["user-1"],
      dedupKey: "payment-rejected:pay-9",
    });
    expect(mocks.sendStaffNotification).not.toHaveBeenCalled();

    mocks.sendNotification.mockClear();
    mocks.rpcResult.data = confirmedRow({ status: "failed", user_id: null, email: "ana@correo.com" });
    await rejectTransferAction(PAYMENT);
    expect(mocks.sendNotification).not.toHaveBeenCalled();
  });

  it("sends nothing when the database refused the action", async () => {
    mocks.rpcResult.data = null;
    mocks.rpcResult.error = { code: "42501" };
    await confirmTransferAction(PAYMENT);
    await rejectTransferAction(PAYMENT);
    expect(mocks.sendStaffNotification).not.toHaveBeenCalled();
    expect(mocks.sendNotification).not.toHaveBeenCalled();
  });
});
