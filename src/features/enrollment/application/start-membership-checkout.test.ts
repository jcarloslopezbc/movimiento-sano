import { describe, expect, it, vi } from "vitest";

import { fakeEnrollmentRepository, fakePaymentGateway, MEMBERSHIP_PRICE } from "./fake-gateway.test-support";
import { startMembershipCheckout } from "./start-membership-checkout";

const URLS = { successUrl: "https://app.example/app/compra/exito?session_id={CHECKOUT_SESSION_ID}", cancelUrl: "https://app.example/app/compra/cancelada" };
const run = (repository = fakeEnrollmentRepository(), gateway = fakePaymentGateway(), userId: string | null = "u1") =>
  startMembershipCheckout({ repository, gateway, ...URLS }, { userId, priceId: MEMBERSHIP_PRICE.id });

describe("startMembershipCheckout", () => {
  it("refuses a caller who is not signed in", async () => {
    const gateway = fakePaymentGateway();
    expect(await run(fakeEnrollmentRepository(), gateway, null)).toEqual({ status: "unauthenticated" });
    expect(gateway.createMembershipCheckoutSession).not.toHaveBeenCalled();
  });

  it("opens Stripe with the stored price, never one from the caller", async () => {
    const repository = fakeEnrollmentRepository();
    const gateway = fakePaymentGateway();
    expect(await run(repository, gateway)).toEqual({ status: "redirect", url: "https://checkout.example/membership" });
    expect(repository.getMembershipPrice).toHaveBeenCalledWith(MEMBERSHIP_PRICE.id);
    expect(gateway.createMembershipCheckoutSession).toHaveBeenCalledWith({ userId: "u1", price: MEMBERSHIP_PRICE, ...URLS });
  });

  it("refuses a price that does not exist, is off, or is not a prepaid card price", async () => {
    const gateway = fakePaymentGateway();
    const cases = [null, { ...MEMBERSHIP_PRICE, isActive: false }, { ...MEMBERSHIP_PRICE, paymentType: "transfer" as const }, { ...MEMBERSHIP_PRICE, paymentType: "card_recurring" as const }];
    for (const price of cases) {
      const repository = fakeEnrollmentRepository({ getMembershipPrice: vi.fn(async () => price) });
      expect(await run(repository, gateway)).toEqual({ status: "not_on_sale" });
    }
    expect(gateway.createMembershipCheckoutSession).not.toHaveBeenCalled();
  });

  it("reports unavailable (and logs) when storage or Stripe fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const gateway = fakePaymentGateway({ createMembershipCheckoutSession: vi.fn(async () => { throw new Error("stripe down"); }) });
    expect(await run(fakeEnrollmentRepository(), gateway)).toEqual({ status: "unavailable" });
    const repository = fakeEnrollmentRepository({ getMembershipPrice: vi.fn(async () => { throw new Error("db down"); }) });
    expect(await run(repository)).toEqual({ status: "unavailable" });
  });
});
