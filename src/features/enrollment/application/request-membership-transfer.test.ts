import { describe, expect, it, vi } from "vitest";

import { fakeEnrollmentRepository, MEMBERSHIP_PRICE } from "./fake-gateway.test-support";
import { type TransferMailer, TransferRefusedError } from "./ports";
import { requestMembershipTransfer } from "./request-membership-transfer";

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
