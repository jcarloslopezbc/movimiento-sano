import { describe, expect, it, vi } from "vitest";

import { fakeEnrollmentRepository, fakePaymentGateway, OFFER } from "./fake-gateway.test-support";
import { startCardCheckout } from "./start-card-checkout";

const URLS = { successUrl: "https://app.example/app/compra/exito?session_id={CHECKOUT_SESSION_ID}", cancelUrl: "https://app.example/app/compra/cancelada" };

describe("startCardCheckout", () => {
  it("refuses a caller who is not signed in", async () => {
    const gateway = fakePaymentGateway();
    const result = await startCardCheckout({ repository: fakeEnrollmentRepository(), gateway, ...URLS }, { userId: null, offerId: OFFER.id });
    expect(result).toEqual({ status: "unauthenticated" });
    expect(gateway.createCheckoutSession).not.toHaveBeenCalled();
  });

  it("refuses an offer that does not exist or is not on sale", async () => {
    const gateway = fakePaymentGateway();
    for (const getOffer of [async () => null, async () => ({ ...OFFER, isActive: false })]) {
      const result = await startCardCheckout({ repository: fakeEnrollmentRepository({ getOffer }), gateway, ...URLS }, { userId: "u1", offerId: OFFER.id });
      expect(result).toEqual({ status: "not_on_sale" });
    }
    expect(gateway.createCheckoutSession).not.toHaveBeenCalled();
  });

  it("refuses when the student has nothing left to buy in the program", async () => {
    const gateway = fakePaymentGateway();
    const repository = fakeEnrollmentRepository({ nextPurchasableBlock: vi.fn(async () => null) });
    const result = await startCardCheckout({ repository, gateway, ...URLS }, { userId: "u1", offerId: OFFER.id });
    expect(result).toEqual({ status: "nothing_to_buy" });
    expect(repository.nextPurchasableBlock).toHaveBeenCalledWith(OFFER.programId);
    expect(gateway.createCheckoutSession).not.toHaveBeenCalled();
  });

  it("builds the session from the offer stored on the server for the signed-in student", async () => {
    const gateway = fakePaymentGateway();
    const repository = fakeEnrollmentRepository();
    const result = await startCardCheckout({ repository, gateway, ...URLS }, { userId: "u1", offerId: OFFER.id });
    expect(result).toEqual({ status: "redirect", url: "https://checkout.example/session" });
    expect(repository.getOffer).toHaveBeenCalledWith(OFFER.id);
    expect(gateway.createCheckoutSession).toHaveBeenCalledWith({ userId: "u1", offer: OFFER, ...URLS });
  });

  it("reports unavailable when the provider or storage fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const gateway = fakePaymentGateway({ createCheckoutSession: vi.fn(async () => { throw new Error("stripe down"); }) });
    const result = await startCardCheckout({ repository: fakeEnrollmentRepository(), gateway, ...URLS }, { userId: "u1", offerId: OFFER.id });
    expect(result).toEqual({ status: "unavailable" });
    error.mockRestore();
  });
});
