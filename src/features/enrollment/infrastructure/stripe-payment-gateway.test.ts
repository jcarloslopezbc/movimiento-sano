import Stripe from "stripe";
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
      landingUrl: "https://www.lauravizcaya.com",
    });
    expect(readStripeEnv({ STRIPE_SECRET_KEY: "sk_test_x" })).toMatchObject({ webhookSecret: null, appUrl: null });
  });

  it("reads the landing URL without a trailing slash, with the launch landing as the default", () => {
    expect(readStripeEnv({ STRIPE_SECRET_KEY: "sk_test_x", LANDING_URL: " https://staging.lauravizcaya.com/ " })?.landingUrl).toBe("https://staging.lauravizcaya.com");
    expect(readStripeEnv({ STRIPE_SECRET_KEY: "sk_test_x" })?.landingUrl).toBe("https://www.lauravizcaya.com");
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

describe("createGuestCheckoutSession", () => {
  it("creates a one-time card payment in MXN for the buyer email, with no user and no reference", async () => {
    const create = vi.fn(async () => ({ url: "https://checkout.stripe.com/c/pay/cs_g" }));
    const stripe = { checkout: { sessions: { create } } } as unknown as Stripe;
    const gateway = createStripePaymentGateway({ secretKey: "sk_test_x", webhookSecret: "whsec_x" }, stripe);

    const session = await gateway.createGuestCheckoutSession({
      email: "ana@correo.com",
      offer: { ...OFFER, priceMxn: 899 },
      successUrl: "https://app.example/gracias",
      cancelUrl: "https://www.lauravizcaya.com/lanzamiento?pago=cancelado",
    });

    expect(session).toEqual({ url: "https://checkout.stripe.com/c/pay/cs_g" });
    expect(create).toHaveBeenCalledWith({
      mode: "payment",
      allowed_payment_method_types: ["card"],
      customer_email: "ana@correo.com",
      metadata: { source: "guia-anual", offer_id: OFFER.id, price_cents: "89900", buyer_email: "ana@correo.com" },
      line_items: [{ quantity: 1, price_data: { currency: "mxn", unit_amount: 89900, product_data: { name: OFFER.title } } }],
      success_url: "https://app.example/gracias",
      cancel_url: "https://www.lauravizcaya.com/lanzamiento?pago=cancelado",
    });
  });

  it("omits the customer email when the form sent none (T6: Stripe collects it on the payment page), keeping the offer metadata", async () => {
    const create = vi.fn(async () => ({ url: "https://checkout.stripe.com/c/pay/cs_g0" }));
    const stripe = { checkout: { sessions: { create } } } as unknown as Stripe;
    const gateway = createStripePaymentGateway({ secretKey: "sk_test_x", webhookSecret: "whsec_x" }, stripe);

    const session = await gateway.createGuestCheckoutSession({
      email: null,
      offer: { ...OFFER, priceMxn: 899 },
      successUrl: "https://www.lauravizcaya.com/lanzamiento/gracias",
      cancelUrl: "https://www.lauravizcaya.com/lanzamiento?pago=cancelado",
    });

    expect(session).toEqual({ url: "https://checkout.stripe.com/c/pay/cs_g0" });
    expect(create).toHaveBeenCalledWith({
      mode: "payment",
      allowed_payment_method_types: ["card"],
      metadata: { source: "guia-anual", offer_id: OFFER.id, price_cents: "89900" },
      line_items: [{ quantity: 1, price_data: { currency: "mxn", unit_amount: 89900, product_data: { name: OFFER.title } } }],
      success_url: "https://www.lauravizcaya.com/lanzamiento/gracias",
      cancel_url: "https://www.lauravizcaya.com/lanzamiento?pago=cancelado",
    });
    const [params] = create.mock.calls as unknown as [Record<string, unknown>][];
    expect(Object.keys(params!)).not.toContain("customer_email");
  });

  it("throws when Stripe returns no checkout URL", async () => {
    const stripe = { checkout: { sessions: { create: vi.fn(async () => ({ url: null })) } } } as unknown as Stripe;
    const gateway = createStripePaymentGateway({ secretKey: "sk_test_x", webhookSecret: "whsec_x" }, stripe);
    await expect(gateway.createGuestCheckoutSession({ email: null, offer: OFFER, successUrl: "a", cancelUrl: "b" })).rejects.toThrow(/without a URL/);
  });
});

describe("parseWebhook guest sessions", () => {
  const gateway = createStripePaymentGateway({ secretKey: "sk_test_x", webhookSecret: "whsec_x" });

  function guestSession(overrides: Record<string, unknown> = {}) {
    return {
      id: "cs_guest_1",
      object: "checkout.session",
      client_reference_id: null,
      metadata: { source: "guia-anual", offer_id: OFFER.id, price_cents: "89900", buyer_email: "ana@correo.com" },
      amount_total: 89900,
      currency: "mxn",
      payment_status: "paid",
      ...overrides,
    };
  }

  function parse(object: Record<string, unknown>) {
    const body = JSON.stringify({ id: "evt_1", object: "event", type: "checkout.session.completed", data: { object } });
    const signature = Stripe.webhooks.generateTestHeaderString({ payload: body, secret: "whsec_x" });
    return gateway.parseWebhook(body, signature);
  }

  it("reads a paid guest session as a guest checkout carried by the buyer email", () => {
    expect(parse(guestSession())).toEqual({
      status: "event",
      event: {
        type: "guest_checkout_completed",
        checkout: { sessionId: "cs_guest_1", buyerEmail: "ana@correo.com", offerId: OFFER.id, amountCents: 89900, quotedCents: 89900, currency: "mxn", paid: true },
      },
    });
  });

  it("reads the email Stripe collected on the payment page when the form sent none", () => {
    const noFormEmail = guestSession({
      metadata: { source: "guia-anual", offer_id: OFFER.id, price_cents: "89900" },
      customer_details: { email: "ana@correo.com" },
    });
    expect(parse(noFormEmail)).toEqual({
      status: "event",
      event: {
        type: "guest_checkout_completed",
        checkout: { sessionId: "cs_guest_1", buyerEmail: "ana@correo.com", offerId: OFFER.id, amountCents: 89900, quotedCents: 89900, currency: "mxn", paid: true },
      },
    });
    const onlyCustomerEmail = guestSession({
      metadata: { source: "guia-anual", offer_id: OFFER.id, price_cents: "89900" },
      customer_details: null,
      customer_email: "otra@correo.com",
    });
    const parsed = parse(onlyCustomerEmail);
    expect(parsed.status === "event" && parsed.event.type === "guest_checkout_completed" && (parsed.event.checkout as { buyerEmail?: string }).buyerEmail).toBe("otra@correo.com");
  });

  it("answers a paid guest session without any email as unclaimable, never a silent unclaimable paid row", () => {
    expect(parse(guestSession({ metadata: { source: "guia-anual", offer_id: OFFER.id, price_cents: "89900" }, customer_details: null, customer_email: null }))).toEqual({
      status: "event",
      event: { type: "guest_checkout_unclaimable", sessionId: "cs_guest_1" },
    });
  });

  it("never reads a membership or review session without a user as a guest checkout", () => {
    for (const kind of ["membership", "technique_review"]) {
      const object = guestSession({ metadata: { source: "guia-anual", kind, offer_id: OFFER.id, price_cents: "89900" }, customer_details: { email: "ana@correo.com" } });
      expect(parse(object)).toEqual({ status: "event", event: { type: "ignored" } });
    }
  });

  it("passes an unpaid guest session through; the use case rejects it", () => {
    const parsed = parse(guestSession({ payment_status: "unpaid" }));
    expect(parsed.status === "event" && parsed.event.type === "guest_checkout_completed" && parsed.event.checkout.paid).toBe(false);
  });

  it("ignores a session of another integration even when it carries a buyer email", () => {
    const foreign = guestSession({ metadata: { source: "otra-tienda", buyer_email: "ana@correo.com", offer_id: OFFER.id, price_cents: "89900" } });
    expect(parse(foreign)).toEqual({ status: "event", event: { type: "ignored" } });
  });

  it("ignores a guest session that also names a user, our signed-in shape contradiction", () => {
    for (const object of [guestSession({ client_reference_id: "user-1" }), guestSession({ metadata: { ...guestSession().metadata, user_id: "user-1" } })]) {
      expect(parse(object)).toEqual({ status: "event", event: { type: "ignored" } });
    }
  });

  it("ignores a guest session without an offer", () => {
    expect(parse(guestSession({ metadata: { source: "guia-anual", price_cents: "89900", buyer_email: "ana@correo.com" } }))).toEqual({ status: "event", event: { type: "ignored" } });
  });
});

describe("parseWebhook invoice.payment_failed", () => {
  const gateway = createStripePaymentGateway({ secretKey: "sk_test_x", webhookSecret: "whsec_x" });

  function failedInvoice(overrides: Record<string, unknown> = {}) {
    return {
      id: "in_fail_1",
      object: "invoice",
      amount_paid: 0,
      currency: "mxn",
      customer: "cus_1",
      parent: { type: "subscription_details", quote_details: null, subscription_details: { subscription: "sub_1", metadata: { source: "guia-anual", kind: "membership_subscription" } } },
      lines: { object: "list", data: [{ id: "il_1", period: { start: 0, end: 1800000000 } }] },
      ...overrides,
    };
  }

  function parse(object: Record<string, unknown>) {
    const body = JSON.stringify({ id: "evt_1", object: "event", type: "invoice.payment_failed", data: { object } });
    const signature = Stripe.webhooks.generateTestHeaderString({ payload: body, secret: "whsec_x" });
    return gateway.parseWebhook(body, signature);
  }

  it("maps a failed subscription charge to the ids the handler needs: invoice, subscription and customer", () => {
    expect(parse(failedInvoice())).toEqual({
      status: "event",
      event: { type: "subscription_invoice_failed", invoice: { invoiceId: "in_fail_1", subscriptionId: "sub_1", customerId: "cus_1" } },
    });
  });

  it("reads the subscription and customer from expanded objects too", () => {
    const parent = { type: "subscription_details", subscription_details: { subscription: { id: "sub_9", object: "subscription" } } };
    expect(parse(failedInvoice({ parent, customer: { id: "cus_9", object: "customer" } }))).toEqual({
      status: "event",
      event: { type: "subscription_invoice_failed", invoice: { invoiceId: "in_fail_1", subscriptionId: "sub_9", customerId: "cus_9" } },
    });
  });

  it("ignores a failed-charge invoice without a subscription it can read, never an error", () => {
    for (const object of [failedInvoice({ parent: null }), failedInvoice({ parent: { type: "subscription_details", subscription_details: null } })]) {
      expect(parse(object)).toEqual({ status: "event", event: { type: "ignored" } });
    }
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
