import { describe, expect, it, vi } from "vitest";

import { fakeEnrollmentRepository, OFFER } from "./fake-gateway.test-support";
import { type TransferMailer, TransferRefusedError } from "./ports";
import { requestTransfer } from "./request-transfer";

// The staff notice reads the payment row's id by the reference the database issued.
const mocks = vi.hoisted(() => ({
  sendStaffNotification: vi.fn(async () => {}),
  paymentIdRow: null as unknown,
  readbackFails: false,
}));

vi.mock("@/shared/infrastructure/supabase/server", () => ({
  createServerSupabase: vi.fn(async () => ({
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "eq"]) chain[method] = () => chain;
      chain.maybeSingle = async () => {
        if (mocks.readbackFails) throw new Error("storage down");
        return { data: table === "payments" ? mocks.paymentIdRow : null, error: null };
      };
      return chain;
    },
  })),
}));
vi.mock("@/features/notifications/infrastructure/server-notifications", () => ({
  sendNotification: vi.fn(async () => {}),
  sendStaffNotification: mocks.sendStaffNotification,
}));

describe("requestTransfer", () => {
  it("refuses a caller who is not signed in without touching storage", async () => {
    const repository = fakeEnrollmentRepository();
    expect(await requestTransfer({ repository }, { userId: null, offerId: OFFER.id })).toEqual({ status: "unauthenticated" });
    expect(repository.requestTransfer).not.toHaveBeenCalled();
  });

  it("returns the reference of the pending transfer", async () => {
    const repository = fakeEnrollmentRepository();
    expect(await requestTransfer({ repository }, { userId: "u1", offerId: OFFER.id })).toEqual({ status: "requested", reference: "MS-ABCD1234" });
    expect(repository.requestTransfer).toHaveBeenCalledWith(OFFER.id);
  });

  it.each(["disabled", "not_on_sale", "nothing_to_buy", "unauthenticated"] as const)("maps the %s refusal", async (reason) => {
    const repository = fakeEnrollmentRepository({
      requestTransfer: vi.fn(async () => {
        throw new TransferRefusedError(reason);
      }),
    });
    expect(await requestTransfer({ repository }, { userId: "u1", offerId: OFFER.id })).toEqual({ status: reason });
  });

  it("reports unavailable (and logs) when storage fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const repository = fakeEnrollmentRepository({
      requestTransfer: vi.fn(async () => {
        throw new Error("boom");
      }),
    });
    expect(await requestTransfer({ repository }, { userId: "u1", offerId: OFFER.id })).toEqual({ status: "unavailable" });
  });

  describe("the staff notice of the pending transfer", () => {
    it("notifies staff once the pending payment is recorded, keyed by its payment id", async () => {
      mocks.paymentIdRow = { id: "pay-9" };
      mocks.readbackFails = false;
      mocks.sendStaffNotification.mockClear();
      const repository = fakeEnrollmentRepository();
      expect(await requestTransfer({ repository }, { userId: "u1", email: "alumna@example.com", offerId: OFFER.id })).toEqual({
        status: "requested",
        reference: "MS-ABCD1234",
      });
      expect(mocks.sendStaffNotification).toHaveBeenCalledTimes(1);
      expect(mocks.sendStaffNotification).toHaveBeenCalledWith({
        kind: "staff.transfer_pending",
        data: { reference: "MS-ABCD1234", amount: "$1,999.90", email: "alumna@example.com" },
        dedupKey: "transfer-pending:pay-9",
      });
    });

    it("sends nothing when the request was refused or the payment row cannot be found", async () => {
      mocks.paymentIdRow = { id: "pay-9" };
      mocks.readbackFails = false;
      mocks.sendStaffNotification.mockClear();
      const repository = fakeEnrollmentRepository({
        requestTransfer: vi.fn(async () => {
          throw new TransferRefusedError("disabled");
        }),
      });
      await requestTransfer({ repository }, { userId: "u1", offerId: OFFER.id });
      expect(mocks.sendStaffNotification).not.toHaveBeenCalled();

      mocks.paymentIdRow = null;
      await requestTransfer({ repository: fakeEnrollmentRepository() }, { userId: "u1", offerId: OFFER.id });
      expect(mocks.sendStaffNotification).not.toHaveBeenCalled();
    });

    it("still returns the reference when the notice could not be recorded", async () => {
      mocks.paymentIdRow = { id: "pay-9" };
      mocks.readbackFails = true;
      vi.spyOn(console, "error").mockImplementation(() => {});
      const repository = fakeEnrollmentRepository();
      expect(await requestTransfer({ repository }, { userId: "u1", email: "alumna@example.com", offerId: OFFER.id })).toEqual({
        status: "requested",
        reference: "MS-ABCD1234",
      });
      expect(mocks.sendStaffNotification).not.toHaveBeenCalled();
    });
  });

  describe("the email with the transfer details", () => {
    const account = { clabe: "012180001234567891", bank: "BBVA", recipient: "Movimiento Sano" };
    const mailer = (): TransferMailer => ({ sendTransferInstructions: vi.fn(async () => {}) });

    it("emails the student the account, the amount and her reference", async () => {
      const repository = fakeEnrollmentRepository({ getTransferAccount: vi.fn(async () => account) });
      const transferMailer = mailer();
      const result = await requestTransfer({ repository, mailer: transferMailer }, { userId: "u1", email: "alumna@example.com", offerId: OFFER.id });
      expect(result).toEqual({ status: "requested", reference: "MS-ABCD1234" });
      expect(transferMailer.sendTransferInstructions).toHaveBeenCalledWith({
        to: "alumna@example.com",
        reference: "MS-ABCD1234",
        amountMxn: OFFER.priceMxn,
        account,
      });
    });

    it("still returns the reference when the email fails", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const repository = fakeEnrollmentRepository({ getTransferAccount: vi.fn(async () => account) });
      const failing: TransferMailer = { sendTransferInstructions: vi.fn(async () => { throw new Error("resend down"); }) };
      expect(await requestTransfer({ repository, mailer: failing }, { userId: "u1", email: "alumna@example.com", offerId: OFFER.id })).toEqual({
        status: "requested",
        reference: "MS-ABCD1234",
      });
    });

    it("sends nothing without transfer details or without her email address", async () => {
      const noAccount = mailer();
      await requestTransfer({ repository: fakeEnrollmentRepository(), mailer: noAccount }, { userId: "u1", email: "alumna@example.com", offerId: OFFER.id });
      expect(noAccount.sendTransferInstructions).not.toHaveBeenCalled();
      const noEmail = mailer();
      const repository = fakeEnrollmentRepository({ getTransferAccount: vi.fn(async () => account) });
      await requestTransfer({ repository, mailer: noEmail }, { userId: "u1", email: null, offerId: OFFER.id });
      expect(noEmail.sendTransferInstructions).not.toHaveBeenCalled();
    });
  });
});
