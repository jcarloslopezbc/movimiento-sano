import { describe, expect, it, vi } from "vitest";

import { fakeEnrollmentRepository, fakePaymentGateway, MEMBERSHIP_PRICE } from "./fake-gateway.test-support";
import { startMembershipSubscription } from "./start-membership-subscription";

const URLS = { successUrl: "https://app.example/app/compra/exito?session_id={CHECKOUT_SESSION_ID}", cancelUrl: "https://app.example/app/compra/cancelada" };
const RECURRING = { ...MEMBERSHIP_PRICE, paymentType: "card_recurring" as const };
const repositoryOf = (price: typeof RECURRING | null = RECURRING) => fakeEnrollmentRepository({ getMembershipPrice: vi.fn(async () => price) });
const run = (repository = repositoryOf(), gateway = fakePaymentGateway(), userId: string | null = "u1") =>
  startMembershipSubscription({ repository, gateway, ...URLS }, { userId, priceId: RECURRING.id });

describe("startMembershipSubscription", () => {
  it("refuses a caller who is not signed in", async () => {
    const gateway = fakePaymentGateway();
    expect(await run(repositoryOf(), gateway, null)).toEqual({ status: "unauthenticated" });
    expect(gateway.createMembershipSubscriptionSession).not.toHaveBeenCalled();
  });

  it("opens a subscription Checkout with the stored price, never one from the caller", async () => {
    const repository = repositoryOf();
    const gateway = fakePaymentGateway();
    expect(await run(repository, gateway)).toEqual({ status: "redirect", url: "https://checkout.example/subscription" });
    expect(repository.getMembershipPrice).toHaveBeenCalledWith(RECURRING.id);
    expect(gateway.createMembershipSubscriptionSession).toHaveBeenCalledWith({ userId: "u1", price: RECURRING, ...URLS });
    expect(gateway.createMembershipCheckoutSession).not.toHaveBeenCalled();
  });

  it("refuses a price that does not exist, is off (price or plan), or is not an auto-renewing card price", async () => {
    const gateway = fakePaymentGateway();
    const cases = [null, { ...RECURRING, isActive: false }, { ...RECURRING, paymentType: "card" as const }, { ...RECURRING, paymentType: "transfer" as const }];
    for (const price of cases) expect(await run(repositoryOf(price as typeof RECURRING | null), gateway)).toEqual({ status: "not_on_sale" });
    expect(gateway.createMembershipSubscriptionSession).not.toHaveBeenCalled();
  });

  it("reports unavailable (and logs) when storage or Stripe fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const gateway = fakePaymentGateway({ createMembershipSubscriptionSession: vi.fn(async () => { throw new Error("stripe down"); }) });
    expect(await run(repositoryOf(), gateway)).toEqual({ status: "unavailable" });
    const failing = fakeEnrollmentRepository({ getMembershipPrice: vi.fn(async () => { throw new Error("db down"); }) });
    expect(await run(failing)).toEqual({ status: "unavailable" });
  });
});
