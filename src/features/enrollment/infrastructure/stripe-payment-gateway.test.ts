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
