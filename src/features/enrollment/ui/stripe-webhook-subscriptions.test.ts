import Stripe from "stripe";
import { afterEach, describe, expect, it, vi } from "vitest";

import { fakeEnrollmentRepository, MEMBERSHIP_PRICE, OFFER } from "../application/fake-gateway.test-support";
import {
  CheckoutRejectedError,
  type EnrollmentRepository,
  type MembershipPaymentFailedNotifier,
  type ReviewPaymentRecorder,
} from "../application/ports";
import { createStripePaymentGateway } from "../infrastructure/stripe-payment-gateway";

vi.mock("server-only", () => ({}));
const { handleStripeWebhook } = await import("./stripe-webhook");

// Subscription events of the membership (odd/tasks/e18-membership.md S4): `invoice.paid` grants,
// `customer.subscription.updated|deleted` move the auto-renew flag, everything else is as before.

const SECRET = "whsec_test";
const gateway = createStripePaymentGateway({ secretKey: "sk_test_x", webhookSecret: SECRET });
const OURS = { source: "guia-anual", kind: "membership_subscription", user_id: "user-1", price_id: MEMBERSHIP_PRICE.id, price_cents: "24900" };
// 2027-01-09 18:00 UTC is noon in Mexico City: the paid period ends on 2027-01-09, the last day of access.
const PERIOD_END = Date.UTC(2027, 0, 9, 18) / 1000;

function event(type: string, object: Record<string, unknown>) {
  return JSON.stringify({ id: "evt_1", object: "event", type, data: { object } });
}

function signed(body: string) {
  const signature = Stripe.webhooks.generateTestHeaderString({ payload: body, secret: SECRET });
  return new Request("https://app.example/api/stripe/webhook", { method: "POST", body, headers: { "stripe-signature": signature } });
}

function invoice(overrides: Record<string, unknown> = {}, metadata: Record<string, string> | null = OURS) {
  return {
    id: "in_1",
    object: "invoice",
    amount_paid: 24900,
    currency: "mxn",
    customer: "cus_1",
    parent: { type: "subscription_details", quote_details: null, subscription_details: { subscription: "sub_1", metadata } },
    lines: { object: "list", data: [{ id: "il_1", period: { start: PERIOD_END - 30 * 86400, end: PERIOD_END } }] },
    ...overrides,
  };
}

function subscription(overrides: Record<string, unknown> = {}) {
  return { id: "sub_1", object: "subscription", status: "active", cancel_at_period_end: false, metadata: OURS, ...overrides };
}

function fakeReviews(): ReviewPaymentRecorder {
  return { recordReviewPayment: vi.fn(async () => {}) };
}

function fakeNotices(): MembershipPaymentFailedNotifier {
  return { membershipPaymentFailed: vi.fn(async () => {}) };
}

const post = (
  type: string,
  object: Record<string, unknown>,
  repository: EnrollmentRepository = fakeEnrollmentRepository(),
  reviews = fakeReviews(),
  notices: MembershipPaymentFailedNotifier = fakeNotices(),
) => handleStripeWebhook(signed(event(type, object)), { repository, gateway, reviews, notices });

afterEach(() => vi.restoreAllMocks());

describe("invoice.paid", () => {
  it("records a paid invoice of our subscription: buyer, price and subscription from its metadata, the amount paid, and the day the paid period ends", async () => {
    const repository = fakeEnrollmentRepository();
    const response = await post("invoice.paid", invoice(), repository);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true, outcome: "recorded" });
    expect(repository.recordSubscriptionInvoice).toHaveBeenCalledWith({
      invoiceId: "in_1",
      subscriptionId: "sub_1",
      customerId: "cus_1",
      userId: "user-1",
      priceId: MEMBERSHIP_PRICE.id,
      amountMxn: 249,
      periodEnd: "2027-01-09",
    });
  });

  it("takes the day the period ends in Mexico City time, and the latest period of the invoice lines", async () => {
    const repository = fakeEnrollmentRepository();
    // 2027-01-10 07:00 UTC is 01:00 on the 10th in Mexico City: access lasts through the 10th.
    const late = Date.UTC(2027, 0, 10, 7) / 1000;
    const lines = { object: "list", data: [{ id: "il_1", period: { start: 0, end: PERIOD_END } }, { id: "il_2", period: { start: 0, end: late } }] };
    await post("invoice.paid", invoice({ lines }), repository);
    expect(repository.recordSubscriptionInvoice).toHaveBeenCalledWith(expect.objectContaining({ periodEnd: "2027-01-10" }));
  });

  it("reads the customer and subscription from expanded objects too", async () => {
    const repository = fakeEnrollmentRepository();
    const parent = { type: "subscription_details", subscription_details: { subscription: { id: "sub_9", object: "subscription" }, metadata: OURS } };
    await post("invoice.paid", invoice({ parent, customer: { id: "cus_9", object: "customer" } }), repository);
    expect(repository.recordSubscriptionInvoice).toHaveBeenCalledWith(expect.objectContaining({ subscriptionId: "sub_9", customerId: "cus_9" }));
  });

  it("does not record an invoice paid at another amount or currency than quoted, and still answers 200", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const repository = fakeEnrollmentRepository();
    for (const overrides of [{ amount_paid: 100 }, { amount_paid: 0 }, { currency: "usd" }]) {
      const response = await post("invoice.paid", invoice(overrides), repository);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ received: true, outcome: "amount_mismatch" });
    }
    expect(repository.recordSubscriptionInvoice).not.toHaveBeenCalled();
  });

  it("ignores invoices that are not a subscription of ours: no subscription, another source or kind, no buyer or price, a malformed quote", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const repository = fakeEnrollmentRepository();
    const objects = [
      invoice({ parent: null }),
      invoice({}, null),
      invoice({}, { ...OURS, source: "other" }),
      invoice({}, { ...OURS, kind: "membership" }),
      invoice({}, { ...OURS, user_id: "" }),
      invoice({}, { ...OURS, price_id: "" }),
      invoice({}, { ...OURS, price_cents: "free" }),
      invoice({ lines: { object: "list", data: [] } }),
    ];
    for (const object of objects) {
      const response = await post("invoice.paid", object, repository);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ received: true, outcome: "ignored" });
    }
    expect(repository.recordSubscriptionInvoice).not.toHaveBeenCalled();
  });

  it("answers 200 when the database refuses it for good (for example a price that is no longer a subscription price), and 500 when storage fails so Stripe retries", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const refusing = fakeEnrollmentRepository({ recordSubscriptionInvoice: vi.fn(async () => { throw new CheckoutRejectedError("P0002"); }) });
    expect(await (await post("invoice.paid", invoice(), refusing)).json()).toEqual({ received: true, outcome: "rejected" });
    const failing = fakeEnrollmentRepository({ recordSubscriptionInvoice: vi.fn(async () => { throw new Error("db down"); }) });
    expect((await post("invoice.paid", invoice(), failing)).status).toBe(500);
  });

  it("is safe to replay: the same event twice carries the same invoice id both times", async () => {
    const repository = fakeEnrollmentRepository();
    const body = event("invoice.paid", invoice());
    const deps = { repository, gateway, reviews: fakeReviews() };
    expect((await handleStripeWebhook(signed(body), deps)).status).toBe(200);
    expect((await handleStripeWebhook(signed(body), deps)).status).toBe(200);
    expect(vi.mocked(repository.recordSubscriptionInvoice).mock.calls.map(([call]) => call.invoiceId)).toEqual(["in_1", "in_1"]);
  });

  it("grants nothing for a failed renewal: invoice.payment_failed never records an invoice (T8: S1)", async () => {
    const repository = fakeEnrollmentRepository({ getMembershipBySubscription: vi.fn(async () => ({ userId: "user-1", planTitle: "Membresía Completa" })) });
    await post("invoice.payment_failed", invoice({ amount_paid: 0 }), repository);
    expect(repository.recordSubscriptionInvoice).not.toHaveBeenCalled();
    expect(repository.setSubscriptionAutoRenew).not.toHaveBeenCalled();
  });
});

describe("invoice.payment_failed (T8: S1)", () => {
  it("warns the owner of the membership the failed subscription belongs to, without recording anything", async () => {
    const repository = fakeEnrollmentRepository({
      getMembershipBySubscription: vi.fn(async () => ({ userId: "user-1", planTitle: "Membresía Completa" })),
    });
    const notices = fakeNotices();
    const response = await post("invoice.payment_failed", invoice({ amount_paid: 0 }), repository, fakeReviews(), notices);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true, outcome: "recorded" });
    expect(repository.getMembershipBySubscription).toHaveBeenCalledWith("sub_1");
    expect(notices.membershipPaymentFailed).toHaveBeenCalledTimes(1);
    expect(notices.membershipPaymentFailed).toHaveBeenCalledWith({ invoiceId: "in_1", userId: "user-1", plan: "Membresía Completa" });
    expect(repository.recordSubscriptionInvoice).not.toHaveBeenCalled();
    expect(repository.setSubscriptionAutoRenew).not.toHaveBeenCalled();
  });

  it("falls back to a generic plan name when the plan title cannot be read", async () => {
    const repository = fakeEnrollmentRepository({ getMembershipBySubscription: vi.fn(async () => ({ userId: "user-1", planTitle: null })) });
    const notices = fakeNotices();
    await post("invoice.payment_failed", invoice({ amount_paid: 0 }), repository, fakeReviews(), notices);
    expect(notices.membershipPaymentFailed).toHaveBeenCalledWith({ invoiceId: "in_1", userId: "user-1", plan: "Tu membresía" });
  });

  it("does nothing when no membership matches the subscription, and still answers 200", async () => {
    const repository = fakeEnrollmentRepository({ getMembershipBySubscription: vi.fn(async () => null) });
    const notices = fakeNotices();
    const response = await post("invoice.payment_failed", invoice({ amount_paid: 0 }), repository, fakeReviews(), notices);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true, outcome: "ignored" });
    expect(repository.getMembershipBySubscription).toHaveBeenCalledWith("sub_1");
    expect(notices.membershipPaymentFailed).not.toHaveBeenCalled();
  });

  it("answers 200 even when the notice could not be recorded", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const repository = fakeEnrollmentRepository({ getMembershipBySubscription: vi.fn(async () => ({ userId: "user-1", planTitle: "Membresía Completa" })) });
    const notices: MembershipPaymentFailedNotifier = { membershipPaymentFailed: vi.fn(async () => { throw new Error("store down"); }) };
    const response = await post("invoice.payment_failed", invoice({ amount_paid: 0 }), repository, fakeReviews(), notices);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true, outcome: "recorded" });
  });

  it("answers 500 when reading the membership fails so Stripe retries", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = fakeEnrollmentRepository({ getMembershipBySubscription: vi.fn(async () => { throw new Error("db down"); }) });
    expect((await post("invoice.payment_failed", invoice({ amount_paid: 0 }), failing)).status).toBe(500);
  });

  it("ignores a failed-charge invoice without a subscription it can read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const repository = fakeEnrollmentRepository();
    const notices = fakeNotices();
    for (const object of [invoice({ amount_paid: 0, parent: null }), invoice({ amount_paid: 0, parent: { type: "subscription_details", subscription_details: { subscription: null, metadata: OURS } } })]) {
      const response = await post("invoice.payment_failed", object, repository, fakeReviews(), notices);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ received: true, outcome: "ignored" });
    }
    expect(repository.getMembershipBySubscription).not.toHaveBeenCalled();
    expect(notices.membershipPaymentFailed).not.toHaveBeenCalled();
  });

  it("is safe to replay: the same event twice carries the same invoice id both times (the dedup key is per invoice)", async () => {
    const repository = fakeEnrollmentRepository({ getMembershipBySubscription: vi.fn(async () => ({ userId: "user-1", planTitle: "Membresía Completa" })) });
    const notices = fakeNotices();
    const body = event("invoice.payment_failed", invoice({ amount_paid: 0 }));
    const deps = { repository, gateway, reviews: fakeReviews(), notices };
    expect((await handleStripeWebhook(signed(body), deps)).status).toBe(200);
    expect((await handleStripeWebhook(signed(body), deps)).status).toBe(200);
    expect(vi.mocked(repository.getMembershipBySubscription).mock.calls.map(([call]) => call)).toEqual(["sub_1", "sub_1"]);
    expect(vi.mocked(notices.membershipPaymentFailed).mock.calls.map(([call]) => (call as { invoiceId: string }).invoiceId)).toEqual(["in_1", "in_1"]);
  });
});

describe("customer.subscription.updated and deleted", () => {
  it("keeps auto-renew on while the subscription is not set to cancel at the period end", async () => {
    const repository = fakeEnrollmentRepository();
    const response = await post("customer.subscription.updated", subscription(), repository);
    expect(await response.json()).toEqual({ received: true, outcome: "recorded" });
    expect(repository.setSubscriptionAutoRenew).toHaveBeenCalledWith("sub_1", true);
  });

  it("turns auto-renew off when she cancels at the period end, and on again when she undoes it", async () => {
    const repository = fakeEnrollmentRepository();
    await post("customer.subscription.updated", subscription({ cancel_at_period_end: true }), repository);
    await post("customer.subscription.updated", subscription({ cancel_at_period_end: false }), repository);
    expect(vi.mocked(repository.setSubscriptionAutoRenew).mock.calls).toEqual([["sub_1", false], ["sub_1", true]]);
  });

  it("turns auto-renew off for a subscription Stripe gave up on, even if it was not set to cancel", async () => {
    const repository = fakeEnrollmentRepository();
    for (const status of ["canceled", "unpaid", "incomplete_expired"]) await post("customer.subscription.updated", subscription({ status }), repository);
    expect(vi.mocked(repository.setSubscriptionAutoRenew).mock.calls).toEqual([["sub_1", false], ["sub_1", false], ["sub_1", false]]);
  });

  it("turns auto-renew off when the subscription is deleted", async () => {
    const repository = fakeEnrollmentRepository();
    const response = await post("customer.subscription.deleted", subscription({ status: "canceled" }), repository);
    expect(await response.json()).toEqual({ received: true, outcome: "recorded" });
    expect(repository.setSubscriptionAutoRenew).toHaveBeenCalledWith("sub_1", false);
  });

  it("ignores subscriptions that are not ours", async () => {
    const repository = fakeEnrollmentRepository();
    await post("customer.subscription.updated", subscription({ metadata: { ...OURS, source: "other" } }), repository);
    await post("customer.subscription.deleted", subscription({ metadata: {} }), repository);
    expect(repository.setSubscriptionAutoRenew).not.toHaveBeenCalled();
  });

  it("answers 500 when storage fails so Stripe retries", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = fakeEnrollmentRepository({ setSubscriptionAutoRenew: vi.fn(async () => { throw new Error("db down"); }) });
    expect((await post("customer.subscription.deleted", subscription(), failing)).status).toBe(500);
  });
});

describe("checkout.session.completed of a subscription", () => {
  it("is ignored quietly: its invoice grants, so the session grants nothing", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const repository = fakeEnrollmentRepository();
    const session = { id: "cs_sub_1", object: "checkout.session", mode: "subscription", client_reference_id: "user-1", metadata: OURS, amount_total: 24900, currency: "mxn", payment_status: "paid" };
    const response = await post("checkout.session.completed", session, repository);
    expect(await response.json()).toEqual({ received: true, outcome: "ignored" });
    expect(repository.recordMembershipCheckout).not.toHaveBeenCalled();
    expect(repository.recordCheckout).not.toHaveBeenCalled();
    expect(repository.recordSubscriptionInvoice).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
  });
});

describe("events of programs, reviews and prepaid memberships are unchanged", () => {
  const base = { object: "checkout.session", client_reference_id: "user-1", currency: "mxn", payment_status: "paid" };

  it("still records a paid program session", async () => {
    const repository = fakeEnrollmentRepository();
    const metadata = { source: "guia-anual", user_id: "user-1", offer_id: OFFER.id, price_cents: "199990" };
    await post("checkout.session.completed", { ...base, id: "cs_p", metadata, amount_total: 199990 }, repository);
    expect(repository.recordCheckout).toHaveBeenCalledWith({ sessionId: "cs_p", userId: "user-1", offerId: OFFER.id, amountMxn: 1999.9, paid: true });
    expect(repository.recordSubscriptionInvoice).not.toHaveBeenCalled();
  });

  it("still records a paid technique review", async () => {
    const repository = fakeEnrollmentRepository();
    const reviews = fakeReviews();
    const metadata = { source: "guia-anual", kind: "technique_review", user_id: "user-1", price_cents: "35000" };
    await post("checkout.session.completed", { ...base, id: "cs_r", metadata, amount_total: 35000 }, repository, reviews);
    expect(reviews.recordReviewPayment).toHaveBeenCalledWith({ sessionId: "cs_r", userId: "user-1", amountCents: 35000 });
    expect(repository.recordSubscriptionInvoice).not.toHaveBeenCalled();
  });

  it("still records a paid prepaid membership session", async () => {
    const repository = fakeEnrollmentRepository();
    const metadata = { source: "guia-anual", kind: "membership", user_id: "user-1", price_id: MEMBERSHIP_PRICE.id, price_cents: "29950" };
    await post("checkout.session.completed", { ...base, id: "cs_m", metadata, amount_total: 29950 }, repository);
    expect(repository.recordMembershipCheckout).toHaveBeenCalledWith({ sessionId: "cs_m", userId: "user-1", priceId: MEMBERSHIP_PRICE.id, amountMxn: 299.5, paid: true });
    expect(repository.recordSubscriptionInvoice).not.toHaveBeenCalled();
  });
});
