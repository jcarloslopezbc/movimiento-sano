import Stripe from "stripe";
import { afterEach, describe, expect, it, vi } from "vitest";

import { fakeEnrollmentRepository, MEMBERSHIP_PRICE, OFFER } from "../application/fake-gateway.test-support";
import { CheckoutRejectedError, type EnrollmentRepository, type ReviewPaymentRecorder } from "../application/ports";
import { createStripePaymentGateway } from "../infrastructure/stripe-payment-gateway";

vi.mock("server-only", () => ({}));
const { handleStripeWebhook } = await import("./stripe-webhook");

const SECRET = "whsec_test";
const gateway = createStripePaymentGateway({ secretKey: "sk_test_x", webhookSecret: SECRET });

function session(overrides: Record<string, unknown> = {}) {
  return {
    id: "cs_test_1",
    object: "checkout.session",
    client_reference_id: "user-1",
    metadata: { source: "guia-anual", user_id: "user-1", offer_id: OFFER.id, price_cents: "199990" },
    amount_total: 199990,
    currency: "mxn",
    payment_status: "paid",
    ...overrides,
  };
}

function event(type: string, object: Record<string, unknown>) {
  return JSON.stringify({ id: "evt_1", object: "event", type, data: { object } });
}

function signed(body: string, secret = SECRET) {
  const signature = Stripe.webhooks.generateTestHeaderString({ payload: body, secret });
  return new Request("https://app.example/api/stripe/webhook", { method: "POST", body, headers: { "stripe-signature": signature } });
}

function reviewSession(overrides: Record<string, unknown> = {}) {
  return session({
    id: "cs_review_1",
    metadata: { source: "guia-anual", kind: "technique_review", user_id: "user-1", price_cents: "35000" },
    amount_total: 35000,
    ...overrides,
  });
}

function fakeReviews(): ReviewPaymentRecorder {
  return { recordReviewPayment: vi.fn(async () => {}) };
}

const run = (request: Request, repository: EnrollmentRepository = fakeEnrollmentRepository(), reviews: ReviewPaymentRecorder = fakeReviews()) =>
  handleStripeWebhook(request, { repository, gateway, reviews });

afterEach(() => vi.restoreAllMocks());

describe("handleStripeWebhook", () => {
  it("answers 400 to a body with a bad or missing signature and records nothing", async () => {
    const repository = fakeEnrollmentRepository();
    const body = event("checkout.session.completed", session());
    expect((await run(signed(body, "whsec_other"), repository)).status).toBe(400);
    expect((await run(new Request("https://app.example/api/stripe/webhook", { method: "POST", body }), repository)).status).toBe(400);
    expect(repository.recordCheckout).not.toHaveBeenCalled();
  });

  it("records a paid completed session with the buyer, offer and amount of the session", async () => {
    const repository = fakeEnrollmentRepository();
    const response = await run(signed(event("checkout.session.completed", session())), repository);
    expect(response.status).toBe(200);
    expect(repository.getOffer).toHaveBeenCalledWith(OFFER.id);
    expect(repository.recordCheckout).toHaveBeenCalledWith({ sessionId: "cs_test_1", userId: "user-1", offerId: OFFER.id, amountMxn: 1999.9, paid: true });
  });

  it("grants a session paid at the price it was created with, even if the offer price changed since", async () => {
    const repository = fakeEnrollmentRepository({ getOffer: vi.fn(async () => ({ ...OFFER, priceMxn: 2499 })) });
    const response = await run(signed(event("checkout.session.completed", session())), repository);
    expect(response.status).toBe(200);
    expect(repository.recordCheckout).toHaveBeenCalledWith({ sessionId: "cs_test_1", userId: "user-1", offerId: OFFER.id, amountMxn: 1999.9, paid: true });
  });

  it("does not grant a paid session of an offer that no longer exists, and answers 200", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const repository = fakeEnrollmentRepository({ getOffer: vi.fn(async () => null) });
    expect((await run(signed(event("checkout.session.completed", session())), repository)).status).toBe(200);
    expect(repository.recordCheckout).not.toHaveBeenCalled();
  });

  it("does not grant a completed session that is not paid", async () => {
    const repository = fakeEnrollmentRepository();
    const response = await run(signed(event("checkout.session.completed", session({ payment_status: "unpaid" }))), repository);
    expect(response.status).toBe(200);
    expect(repository.recordCheckout).not.toHaveBeenCalled();
  });

  it("does not grant when the paid amount or currency differs from the quoted price, and still answers 200", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const repository = fakeEnrollmentRepository();
    for (const override of [{ amount_total: 100 }, { currency: "usd" }]) {
      expect((await run(signed(event("checkout.session.completed", session(override))), repository)).status).toBe(200);
    }
    expect(repository.recordCheckout).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
  });

  it("does not grant a session without our buyer and offer metadata, and answers 200", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const repository = fakeEnrollmentRepository();
    const response = await run(signed(event("checkout.session.completed", session({ client_reference_id: null, metadata: {} }))), repository);
    expect(response.status).toBe(200);
    expect(repository.recordCheckout).not.toHaveBeenCalled();
  });

  it("does not grant a session this app did not create, or whose buyer does not match, and answers 200", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const repository = fakeEnrollmentRepository();
    const foreign = session({ metadata: { user_id: "user-1", offer_id: OFFER.id } });
    expect((await run(signed(event("checkout.session.completed", foreign)), repository)).status).toBe(200);
    const otherBuyer = session({ metadata: { source: "guia-anual", user_id: "user-2", offer_id: OFFER.id, price_cents: "199990" } });
    expect((await run(signed(event("checkout.session.completed", otherBuyer)), repository)).status).toBe(200);
    expect(repository.recordCheckout).not.toHaveBeenCalled();
  });

  it("answers 200 when the database refuses the checkout for good, so Stripe does not retry", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const refusing = fakeEnrollmentRepository({ recordCheckout: vi.fn(async () => { throw new CheckoutRejectedError("22P02"); }) });
    const response = await run(signed(event("checkout.session.completed", session())), refusing);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true, outcome: "rejected" });
  });

  it("ignores other events with a 200", async () => {
    const repository = fakeEnrollmentRepository();
    const response = await run(signed(event("charge.refunded", { id: "ch_1", object: "charge" })), repository);
    expect(response.status).toBe(200);
    expect(repository.recordCheckout).not.toHaveBeenCalled();
  });

  it("answers 500 when storage fails so Stripe retries", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = fakeEnrollmentRepository({ recordCheckout: vi.fn(async () => { throw new Error("db down"); }) });
    expect((await run(signed(event("checkout.session.completed", session())), failing)).status).toBe(500);
    const noOffer = fakeEnrollmentRepository({ getOffer: vi.fn(async () => { throw new Error("db down"); }) });
    expect((await run(signed(event("checkout.session.completed", session())), noOffer)).status).toBe(500);
  });

  it("is safe to replay: the same event twice records the same session twice and answers 200 both times", async () => {
    const repository = fakeEnrollmentRepository();
    const body = event("checkout.session.completed", session());
    expect((await run(signed(body), repository)).status).toBe(200);
    expect((await run(signed(body), repository)).status).toBe(200);
    // Idempotency lives in the database, keyed by the session id: both calls carry the same one.
    const calls = vi.mocked(repository.recordCheckout).mock.calls;
    expect(calls.map(([call]) => call.sessionId)).toEqual(["cs_test_1", "cs_test_1"]);
  });

  it("records a paid technique review for the buyer at the amount of the session, without touching offers", async () => {
    const repository = fakeEnrollmentRepository();
    const reviews = fakeReviews();
    const response = await run(signed(event("checkout.session.completed", reviewSession())), repository, reviews);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true, outcome: "recorded" });
    expect(reviews.recordReviewPayment).toHaveBeenCalledWith({ sessionId: "cs_review_1", userId: "user-1", amountCents: 35000 });
    expect(repository.getOffer).not.toHaveBeenCalled();
    expect(repository.recordCheckout).not.toHaveBeenCalled();
  });

  it("does not record a review that is unpaid, or paid at another amount or currency than quoted", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const reviews = fakeReviews();
    for (const overrides of [{ payment_status: "unpaid" }, { amount_total: 100 }, { currency: "usd" }]) {
      expect((await run(signed(event("checkout.session.completed", reviewSession(overrides))), fakeEnrollmentRepository(), reviews)).status).toBe(200);
    }
    expect(reviews.recordReviewPayment).not.toHaveBeenCalled();
  });

  it("does not record a review whose buyer does not match or that this app did not create", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const reviews = fakeReviews();
    const foreign = reviewSession({ metadata: { source: "other", kind: "technique_review", user_id: "user-1", price_cents: "35000" } });
    const mismatch = reviewSession({ client_reference_id: "user-2" });
    for (const object of [foreign, mismatch]) {
      expect((await run(signed(event("checkout.session.completed", object)), fakeEnrollmentRepository(), reviews)).status).toBe(200);
    }
    expect(reviews.recordReviewPayment).not.toHaveBeenCalled();
  });

  it("answers 500 when recording a review fails so Stripe retries", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const reviews: ReviewPaymentRecorder = { recordReviewPayment: vi.fn(async () => { throw new Error("db down"); }) };
    expect((await run(signed(event("checkout.session.completed", reviewSession())), fakeEnrollmentRepository(), reviews)).status).toBe(500);
  });

  it("never grants an offer for a review session, even one carrying an offer id", async () => {
    const repository = fakeEnrollmentRepository();
    const reviews = fakeReviews();
    const withOffer = reviewSession({ metadata: { source: "guia-anual", kind: "technique_review", user_id: "user-1", offer_id: OFFER.id, price_cents: "35000" } });
    expect((await run(signed(event("checkout.session.completed", withOffer)), repository, reviews)).status).toBe(200);
    expect(repository.recordCheckout).not.toHaveBeenCalled();
    expect(reviews.recordReviewPayment).toHaveBeenCalledTimes(1);
  });

  describe("membership sessions", () => {
    function membershipSession(overrides: Record<string, unknown> = {}) {
      return session({
        id: "cs_member_1",
        metadata: { source: "guia-anual", kind: "membership", user_id: "user-1", price_id: MEMBERSHIP_PRICE.id, price_cents: "29950" },
        amount_total: 29950,
        ...overrides,
      });
    }
    const post = (object: Record<string, unknown>, repository: EnrollmentRepository) => run(signed(event("checkout.session.completed", object)), repository);

    it("records a paid membership session for the buyer at the amount of the session, without touching offers", async () => {
      const repository = fakeEnrollmentRepository();
      const response = await post(membershipSession(), repository);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ received: true, outcome: "recorded" });
      expect(repository.getMembershipPrice).toHaveBeenCalledWith(MEMBERSHIP_PRICE.id);
      expect(repository.recordMembershipCheckout).toHaveBeenCalledWith({ sessionId: "cs_member_1", userId: "user-1", priceId: MEMBERSHIP_PRICE.id, amountMxn: 299.5, paid: true });
      expect(repository.getOffer).not.toHaveBeenCalled();
      expect(repository.recordCheckout).not.toHaveBeenCalled();
    });

    it("grants a session paid at the quoted price even if the price changed since", async () => {
      const repository = fakeEnrollmentRepository({ getMembershipPrice: vi.fn(async () => ({ ...MEMBERSHIP_PRICE, priceMxn: 999 })) });
      await post(membershipSession(), repository);
      expect(repository.recordMembershipCheckout).toHaveBeenCalledWith(expect.objectContaining({ amountMxn: 299.5 }));
    });

    it("does not record a session that is unpaid, or paid at another amount or currency than quoted", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const repository = fakeEnrollmentRepository();
      for (const overrides of [{ payment_status: "unpaid" }, { amount_total: 100 }, { currency: "usd" }]) {
        expect((await post(membershipSession(overrides), repository)).status).toBe(200);
      }
      expect(repository.recordMembershipCheckout).not.toHaveBeenCalled();
    });

    it("does not record a session of an unknown price, and answers 200 with unknown_offer", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const repository = fakeEnrollmentRepository({ getMembershipPrice: vi.fn(async () => null) });
      const response = await post(membershipSession(), repository);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ received: true, outcome: "unknown_offer" });
      expect(repository.recordMembershipCheckout).not.toHaveBeenCalled();
    });

    it("does not record a session without a price, of another source, or whose buyer does not match", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const repository = fakeEnrollmentRepository();
      const noPrice = membershipSession({ metadata: { source: "guia-anual", kind: "membership", user_id: "user-1", price_cents: "29950" } });
      const foreign = membershipSession({ metadata: { source: "other", kind: "membership", user_id: "user-1", price_id: MEMBERSHIP_PRICE.id, price_cents: "29950" } });
      for (const object of [noPrice, foreign, membershipSession({ client_reference_id: "user-2" })]) expect((await post(object, repository)).status).toBe(200);
      expect(repository.recordMembershipCheckout).not.toHaveBeenCalled();
    });

    it("answers 200 when the database refuses it for good, and 500 when storage fails so Stripe retries", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const refusing = fakeEnrollmentRepository({ recordMembershipCheckout: vi.fn(async () => { throw new CheckoutRejectedError("P0002"); }) });
      expect(await (await post(membershipSession(), refusing)).json()).toEqual({ received: true, outcome: "rejected" });
      const failing = fakeEnrollmentRepository({ recordMembershipCheckout: vi.fn(async () => { throw new Error("db down"); }) });
      expect((await post(membershipSession(), failing)).status).toBe(500);
      const noPrice = fakeEnrollmentRepository({ getMembershipPrice: vi.fn(async () => { throw new Error("db down"); }) });
      expect((await post(membershipSession(), noPrice)).status).toBe(500);
    });

    it("is safe to replay: the same event twice carries the same session id both times", async () => {
      const repository = fakeEnrollmentRepository();
      const body = event("checkout.session.completed", membershipSession());
      expect((await run(signed(body), repository)).status).toBe(200);
      expect((await run(signed(body), repository)).status).toBe(200);
      expect(vi.mocked(repository.recordMembershipCheckout).mock.calls.map(([call]) => call.sessionId)).toEqual(["cs_member_1", "cs_member_1"]);
    });
  });
});

