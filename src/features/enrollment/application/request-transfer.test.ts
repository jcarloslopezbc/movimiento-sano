import { describe, expect, it, vi } from "vitest";

import { fakeEnrollmentRepository, OFFER } from "./fake-gateway.test-support";
import { type TransferMailer, TransferRefusedError } from "./ports";
import { requestTransfer } from "./request-transfer";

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
