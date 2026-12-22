import { describe, expect, it, vi } from "vitest";

import { fakeEnrollmentRepository, MEMBERSHIP_PRICE } from "./fake-gateway.test-support";
import { type TransferMailer, TransferRefusedError } from "./ports";
import { requestMembershipTransfer } from "./request-membership-transfer";

// The staff notice reads the membership payment row's id by the reference the database issued.
const mocks = vi.hoisted(() => ({
  sendStaffNotification: vi.fn(async () => {}),
  paymentIdRow: null as unknown,
}));

vi.mock("@/shared/infrastructure/supabase/server", () => ({
  createServerSupabase: vi.fn(async () => ({
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "eq"]) chain[method] = () => chain;
      chain.maybeSingle = async () => ({ data: table === "membership_payments" ? mocks.paymentIdRow : null, error: null });
      return chain;
    },
  })),
}));
vi.mock("@/features/notifications/infrastructure/server-notifications", () => ({
  sendNotification: vi.fn(async () => {}),
  sendStaffNotification: mocks.sendStaffNotification,
}));

describe("requestMembershipTransfer", () => {
  it("refuses a caller who is not signed in without touching storage", async () => {
    const repository = fakeEnrollmentRepository();
    expect(await requestMembershipTransfer({ repository }, { userId: null, priceId: MEMBERSHIP_PRICE.id })).toEqual({ status: "unauthenticated" });
    expect(repository.requestMembershipTransfer).not.toHaveBeenCalled();
  });

  it("returns the reference of her pending transfer", async () => {
    const repository = fakeEnrollmentRepository();
    expect(await requestMembershipTransfer({ repository }, { userId: "u1", priceId: MEMBERSHIP_PRICE.id })).toEqual({ status: "requested", reference: "MS-ABCD1234" });
    expect(repository.requestMembershipTransfer).toHaveBeenCalledWith(MEMBERSHIP_PRICE.id);
  });

  it.each(["disabled", "not_on_sale", "unauthenticated"] as const)("maps the %s refusal", async (reason) => {
    const repository = fakeEnrollmentRepository({ requestMembershipTransfer: vi.fn(async () => { throw new TransferRefusedError(reason); }) });
    expect(await requestMembershipTransfer({ repository }, { userId: "u1", priceId: MEMBERSHIP_PRICE.id })).toEqual({ status: reason });
  });

  it("reports unavailable (and logs) when storage fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const repository = fakeEnrollmentRepository({ requestMembershipTransfer: vi.fn(async () => { throw new Error("db down"); }) });
    expect(await requestMembershipTransfer({ repository }, { userId: "u1", priceId: MEMBERSHIP_PRICE.id })).toEqual({ status: "unavailable" });
  });

  describe("the staff notice of the pending transfer", () => {
    it("notifies staff once the pending membership payment is recorded, keyed by its payment id", async () => {
      mocks.paymentIdRow = { id: "mpay-9" };
      mocks.sendStaffNotification.mockClear();
      expect(await requestMembershipTransfer({ repository: fakeEnrollmentRepository() }, { userId: "u1", email: "alumna@example.com", priceId: MEMBERSHIP_PRICE.id })).toEqual({
        status: "requested",
        reference: "MS-ABCD1234",
      });
      expect(mocks.sendStaffNotification).toHaveBeenCalledTimes(1);
      expect(mocks.sendStaffNotification).toHaveBeenCalledWith({
        kind: "staff.transfer_pending",
        data: { reference: "MS-ABCD1234", amount: "$299.50", email: "alumna@example.com" },
        dedupKey: "transfer-pending:mpay-9",
      });
    });

    it("sends nothing when the request was refused or the payment row cannot be found", async () => {
      mocks.paymentIdRow = { id: "mpay-9" };
      mocks.sendStaffNotification.mockClear();
      const repository = fakeEnrollmentRepository({ requestMembershipTransfer: vi.fn(async () => { throw new TransferRefusedError("disabled"); }) });
      await requestMembershipTransfer({ repository }, { userId: "u1", priceId: MEMBERSHIP_PRICE.id });
      expect(mocks.sendStaffNotification).not.toHaveBeenCalled();

      mocks.paymentIdRow = null;
      await requestMembershipTransfer({ repository: fakeEnrollmentRepository() }, { userId: "u1", priceId: MEMBERSHIP_PRICE.id });
      expect(mocks.sendStaffNotification).not.toHaveBeenCalled();
    });
  });

  it("emails her the details when a mailer is given, and a failed email never fails the request", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const account = { clabe: "012180001234567891", bank: "BBVA", recipient: "Movimiento Sano" };
    const repository = fakeEnrollmentRepository({ getTransferAccount: vi.fn(async () => account) });
    const mailer: TransferMailer = { sendTransferInstructions: vi.fn(async () => {}) };
    await requestMembershipTransfer({ repository, mailer }, { userId: "u1", email: "a@b.mx", priceId: MEMBERSHIP_PRICE.id });
    expect(mailer.sendTransferInstructions).toHaveBeenCalledWith({ to: "a@b.mx", reference: "MS-ABCD1234", amountMxn: MEMBERSHIP_PRICE.priceMxn, account });
    const failing: TransferMailer = { sendTransferInstructions: vi.fn(async () => { throw new Error("smtp"); }) };
    expect(await requestMembershipTransfer({ repository, mailer: failing }, { userId: "u1", email: "a@b.mx", priceId: MEMBERSHIP_PRICE.id })).toEqual({ status: "requested", reference: "MS-ABCD1234" });
  });
});
