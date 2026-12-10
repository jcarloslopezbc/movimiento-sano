import type Stripe from "stripe";
import { describe, expect, it, vi } from "vitest";

import { MEMBERSHIP_PRICE, OFFER } from "../application/fake-gateway.test-support";

vi.mock("server-only", () => ({}));
const { createStripePaymentGateway, readStripeEnv } = await import("./stripe-payment-gateway");

describe("createCheckoutSession", () => {
  it("creates a one-time card payment in MXN priced in centavos from the offer, tagged with buyer and offer", async () => {
    const create = vi.fn(async () => ({ url: "https://checkout.stripe.com/c/pay/cs_1" }));
    const stripe = { checkout: { sessions: { create } } } as unknown as Stripe;
    const gateway = createStripePaymentGateway({ secretKey: "sk_test_x", webhookSecret: "whsec_x" }, stripe);

    const session = await gateway.createCheckoutSession({ userId: "user-1", offer: OFFER, successUrl: "https://app.example/ok", cancelUrl: "https://app.example/no" });

    expect(session).toEqual({ url: "https://checkout.stripe.com/c/pay/cs_1" });
    expect(create).toHaveBeenCalledWith({
      mode: "payment",
      allowed_payment_method_types: ["card"],
      client_reference_id: "user-1",
      metadata: { source: "guia-anual", user_id: "user-1", offer_id: OFFER.id, price_cents: "199990" },
      line_items: [{ quantity: 1, price_data: { currency: "mxn", unit_amount: 199990, product_data: { name: OFFER.title } } }],
      success_url: "https://app.example/ok",
      cancel_url: "https://app.example/no",
    });
  });

  it("throws when Stripe returns no checkout URL", async () => {
    const stripe = { checkout: { sessions: { create: vi.fn(async () => ({ url: null })) } } } as unknown as Stripe;
    const gateway = createStripePaymentGateway({ secretKey: "sk_test_x", webhookSecret: "whsec_x" }, stripe);
    await expect(gateway.createCheckoutSession({ userId: "u", offer: OFFER, successUrl: "a", cancelUrl: "b" })).rejects.toThrow();
  });
});

describe("createReviewCheckoutSession", () => {
  it("creates a one-time card payment for one technique review, tagged with the buyer, the kind and the quoted price", async () => {
    const create = vi.fn(async () => ({ url: "https://checkout.stripe.com/c/pay/cs_2" }));
    const stripe = { checkout: { sessions: { create } } } as unknown as Stripe;
    const gateway = createStripePaymentGateway({ secretKey: "sk_test_x", webhookSecret: "whsec_x" }, stripe);

    const session = await gateway.createReviewCheckoutSession({ userId: "user-1", priceMxn: 350.5, successUrl: "https://app.example/ok", cancelUrl: "https://app.example/no" });

    expect(session).toEqual({ url: "https://checkout.stripe.com/c/pay/cs_2" });
    expect(create).toHaveBeenCalledWith({
      mode: "payment",
      allowed_payment_method_types: ["card"],
      client_reference_id: "user-1",
      metadata: { source: "guia-anual", kind: "technique_review", user_id: "user-1", price_cents: "35050" },
      line_items: [{ quantity: 1, price_data: { currency: "mxn", unit_amount: 35050, product_data: { name: "Revisión de técnica" } } }],
      success_url: "https://app.example/ok",
      cancel_url: "https://app.example/no",
    });
  });
});

describe("readStripeEnv", () => {
  it("needs the secret key, and reads the webhook secret and the app URL without a trailing slash", () => {
    expect(readStripeEnv({})).toBeNull();
    expect(readStripeEnv({ STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: "whsec_x", APP_URL: "https://app.example/" })).toEqual({
      secretKey: "sk_test_x",
      webhookSecret: "whsec_x",
      appUrl: "https://app.example",
    });
    expect(readStripeEnv({ STRIPE_SECRET_KEY: "sk_test_x" })).toMatchObject({ webhookSecret: null, appUrl: null });
  });
});

describe("createMembershipCheckoutSession", () => {
  it("creates a one-time card payment in MXN priced in centavos from the stored price, tagged as a membership", async () => {
    const create = vi.fn(async () => ({ url: "https://checkout.stripe.com/c/pay/cs_2" }));
    const stripe = { checkout: { sessions: { create } } } as unknown as Stripe;
    const gateway = createStripePaymentGateway({ secretKey: "sk_test_x", webhookSecret: "whsec_x" }, stripe);

    const session = await gateway.createMembershipCheckoutSession({ userId: "user-1", price: MEMBERSHIP_PRICE, successUrl: "https://app.example/ok", cancelUrl: "https://app.example/no" });

    expect(session).toEqual({ url: "https://checkout.stripe.com/c/pay/cs_2" });
    expect(create).toHaveBeenCalledWith({
      mode: "payment",
      allowed_payment_method_types: ["card"],
      client_reference_id: "user-1",
      metadata: { source: "guia-anual", kind: "membership", user_id: "user-1", price_id: MEMBERSHIP_PRICE.id, price_cents: "29950" },
      line_items: [{ quantity: 1, price_data: { currency: "mxn", unit_amount: 29950, product_data: { name: "Membresía Completa · Mensual" } } }],
      success_url: "https://app.example/ok",
      cancel_url: "https://app.example/no",
    });
  });

  it("throws when Stripe returns no checkout URL", async () => {
    const stripe = { checkout: { sessions: { create: vi.fn(async () => ({ url: null })) } } } as unknown as Stripe;
    const gateway = createStripePaymentGateway({ secretKey: "sk_test_x", webhookSecret: "whsec_x" }, stripe);
    await expect(gateway.createMembershipCheckoutSession({ userId: "u", price: MEMBERSHIP_PRICE, successUrl: "a", cancelUrl: "b" })).rejects.toThrow(/without a URL/);
  });
});

describe("createMembershipSubscriptionSession", () => {
  const gatewayWith = (create: (...args: never[]) => unknown) =>
    createStripePaymentGateway({ secretKey: "sk_test_x", webhookSecret: "whsec_x" }, { checkout: { sessions: { create } } } as unknown as Stripe);
  const request = { userId: "user-1", successUrl: "https://app.example/ok", cancelUrl: "https://app.example/no" };
  const RECURRING = { ...MEMBERSHIP_PRICE, paymentType: "card_recurring" as const };

  it("opens a subscription Checkout with an inline monthly price in centavos from the stored price, tagged on the session and on the subscription", async () => {
    const create = vi.fn(async () => ({ url: "https://checkout.stripe.com/c/pay/cs_3" }));
    const session = await gatewayWith(create).createMembershipSubscriptionSession({ ...request, price: RECURRING });

    expect(session).toEqual({ url: "https://checkout.stripe.com/c/pay/cs_3" });
    const metadata = { source: "guia-anual", kind: "membership_subscription", user_id: "user-1", price_id: RECURRING.id, price_cents: "29950" };
    expect(create).toHaveBeenCalledWith({
      mode: "subscription",
      allowed_payment_method_types: ["card"],
      client_reference_id: "user-1",
      metadata,
      subscription_data: { metadata },
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "mxn",
            unit_amount: 29950,
            recurring: { interval: "month", interval_count: 1 },
            product_data: { name: "Membresía Completa · Mensual" },
          },
        },
      ],
      success_url: "https://app.example/ok",
      cancel_url: "https://app.example/no",
    });
  });

  it("charges every 2 months for a bimonthly price and every year for an annual one", async () => {
    const create = vi.fn<(params: { line_items: { price_data: { recurring: unknown } }[] }) => Promise<{ url: string }>>(async () => ({ url: "https://checkout.stripe.com/c/pay/cs_4" }));
    const gateway = gatewayWith(create);
    await gateway.createMembershipSubscriptionSession({ ...request, price: { ...RECURRING, period: "bimonthly" } });
    await gateway.createMembershipSubscriptionSession({ ...request, price: { ...RECURRING, period: "annual" } });
    const recurring = create.mock.calls.map(([params]) => params.line_items[0]!.price_data.recurring);
    expect(recurring).toEqual([{ interval: "month", interval_count: 2 }, { interval: "year", interval_count: 1 }]);
  });

  it("throws when Stripe returns no checkout URL", async () => {
    const gateway = gatewayWith(vi.fn(async () => ({ url: null })));
    await expect(gateway.createMembershipSubscriptionSession({ ...request, price: RECURRING })).rejects.toThrow(/without a URL/);
  });
});

describe("setSubscriptionAutoRenew", () => {
  const gatewayWith = (update: ReturnType<typeof vi.fn>) =>
    createStripePaymentGateway({ secretKey: "sk_test_x", webhookSecret: "whsec_x" }, { subscriptions: { update } } as unknown as Stripe);

  it("cancels at the period end when auto-renew is turned off, and undoes it when turned back on", async () => {
    const update = vi.fn(async () => ({}));
    const gateway = gatewayWith(update);
    await gateway.setSubscriptionAutoRenew("sub_1", false);
    await gateway.setSubscriptionAutoRenew("sub_1", true);
    expect(update.mock.calls).toEqual([["sub_1", { cancel_at_period_end: true }], ["sub_1", { cancel_at_period_end: false }]]);
  });

  it("lets a Stripe failure through so nothing is recorded as changed", async () => {
    const gateway = gatewayWith(vi.fn(async () => { throw new Error("stripe down"); }));
    await expect(gateway.setSubscriptionAutoRenew("sub_1", false)).rejects.toThrow("stripe down");
  });
});
