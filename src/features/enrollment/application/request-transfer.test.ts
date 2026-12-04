import { describe, expect, it, vi } from "vitest";

import { fakeEnrollmentRepository, OFFER } from "./fake-gateway.test-support";
import { TransferRefusedError } from "./ports";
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
});
