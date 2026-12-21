import Stripe from "stripe";
import { afterEach, describe, expect, it, vi } from "vitest";

import { accessToday } from "@/features/workout-session/domain/today";

import { fakeEnrollmentRepository, MEMBERSHIP_PRICE, OFFER } from "../application/fake-gateway.test-support";
import { CheckoutRejectedError, type EnrollmentRepository, type GuestPurchaseMailer, type ReviewPaymentRecorder } from "../application/ports";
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


describe("handleStripeWebhook guest sessions", () => {
  // The day after today (a Mexico City calendar day): an access date that is still ahead.
  const DAY = (offset: number) => new Date(Date.parse(`${accessToday()}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);

  function guestSession(overrides: Record<string, unknown> = {}) {
    return session({
      id: "cs_guest_1",
      client_reference_id: null,
      metadata: { source: "guia-anual", offer_id: OFFER.id, price_cents: "89900", buyer_email: "ana@correo.com" },
      amount_total: 89900,
      ...overrides,
    });
  }

  function fakeGuests(): GuestPurchaseMailer {
    return {
      sendPurchaseSteps: vi.fn(async () => {}),
    };
  }

  const post = (
    object: Record<string, unknown>,
    deps: { repository?: EnrollmentRepository; reviews?: ReviewPaymentRecorder; guests?: GuestPurchaseMailer } = {},
  ) =>
    handleStripeWebhook(signed(event("checkout.session.completed", object)), {
      repository: deps.repository ?? fakeEnrollmentRepository(),
      gateway,
      reviews: deps.reviews ?? fakeReviews(),
      guests: deps.guests,
    });

  it("records a paid guest checkout by the buyer email and sends the steps email", async () => {
    const repository = fakeEnrollmentRepository({ getProgram: vi.fn(async () => ({ title: "Sistema de Fuerza Progresiva", accessFrom: DAY(1) })) });
    const guests = fakeGuests();
    const response = await post(guestSession(), { repository, guests });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true, outcome: "recorded" });
    expect(repository.getOffer).toHaveBeenCalledWith(OFFER.id);
    expect(repository.recordGuestCheckout).toHaveBeenCalledWith({ sessionId: "cs_guest_1", email: "ana@correo.com", offerId: OFFER.id, amountMxn: 899, paid: true });
    expect(repository.recordCheckout).not.toHaveBeenCalled();
    expect(guests.sendPurchaseSteps).toHaveBeenCalledWith({
      to: "ana@correo.com",
      sessionId: "cs_guest_1",
      offerTitle: OFFER.title,
      programTitle: "Sistema de Fuerza Progresiva",
      amountMxn: 899,
      startsOn: DAY(1),
    });
  });

  it("records the checkout with the email Stripe collected when the form sent none (T6)", async () => {
    const repository = fakeEnrollmentRepository();
    const guests = fakeGuests();
    const response = await post(
      guestSession({ metadata: { source: "guia-anual", offer_id: OFFER.id, price_cents: "89900" }, customer_details: { email: "ana@correo.com" } }),
      { repository, guests },
    );

    expect(await response.json()).toEqual({ received: true, outcome: "recorded" });
    expect(repository.recordGuestCheckout).toHaveBeenCalledWith({ sessionId: "cs_guest_1", email: "ana@correo.com", offerId: OFFER.id, amountMxn: 899, paid: true });
    expect(guests.sendPurchaseSteps).toHaveBeenCalledWith(expect.objectContaining({ to: "ana@correo.com" }));
  });

  it("answers unclaimable, records nothing and sends no email when no email can be determined", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const repository = fakeEnrollmentRepository();
    const guests = fakeGuests();
    const response = await post(
      guestSession({ metadata: { source: "guia-anual", offer_id: OFFER.id, price_cents: "89900" }, customer_details: null, customer_email: null }),
      { repository, guests },
    );

    expect(await response.json()).toEqual({ received: true, outcome: "unclaimable" });
    expect(repository.recordGuestCheckout).not.toHaveBeenCalled();
    expect(repository.recordCheckout).not.toHaveBeenCalled();
    expect(guests.sendPurchaseSteps).not.toHaveBeenCalled();
  });

  it("sends the email without a start date when no access date is ahead", async () => {
    const repository = fakeEnrollmentRepository({ getProgram: vi.fn(async () => ({ title: "Sistema", accessFrom: DAY(-1) })) });
    const guests = fakeGuests();
    await post(guestSession(), { repository, guests });
    const email = vi.mocked(guests.sendPurchaseSteps).mock.calls[0]![0] as Parameters<GuestPurchaseMailer["sendPurchaseSteps"]>[0];
    expect(email.startsOn).toBeUndefined();
    expect(email.programTitle).toBe("Sistema");
  });

  it("keeps the checkout recorded when reading the program fails, and emails without its data", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const repository = fakeEnrollmentRepository({ getProgram: vi.fn(async () => { throw new Error("db down"); }) });
    const guests = fakeGuests();
    const response = await post(guestSession(), { repository, guests });
    expect(await response.json()).toEqual({ received: true, outcome: "recorded" });
    const email = vi.mocked(guests.sendPurchaseSteps).mock.calls[0]![0] as Parameters<GuestPurchaseMailer["sendPurchaseSteps"]>[0];
    expect(email.programTitle).toBeNull();
    expect(email.startsOn).toBeUndefined();
  });

  it("does not record an unpaid guest session", async () => {
    const repository = fakeEnrollmentRepository();
    const guests = fakeGuests();
    const response = await post(guestSession({ payment_status: "unpaid" }), { repository, guests });
    expect(await response.json()).toEqual({ received: true, outcome: "not_paid" });
    expect(repository.recordGuestCheckout).not.toHaveBeenCalled();
    expect(guests.sendPurchaseSteps).not.toHaveBeenCalled();
  });

  it("does not record a guest session paid at another amount or currency than quoted", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const repository = fakeEnrollmentRepository();
    const guests = fakeGuests();
    for (const override of [{ amount_total: 100 }, { currency: "usd" }]) {
      expect((await post(guestSession(override), { repository, guests })).status).toBe(200);
    }
    expect(repository.recordGuestCheckout).not.toHaveBeenCalled();
    expect(guests.sendPurchaseSteps).not.toHaveBeenCalled();
  });

  it("does not record a session of another integration, or one that also names a user", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const repository = fakeEnrollmentRepository();
    const guests = fakeGuests();
    const foreign = guestSession({ metadata: { source: "otra-tienda", buyer_email: "ana@correo.com", offer_id: OFFER.id, price_cents: "89900" } });
    const withReference = guestSession({ client_reference_id: "user-1" });
    const withUser = guestSession({ metadata: { ...guestSession().metadata, user_id: "user-1" } });
    for (const object of [foreign, withReference, withUser]) {
      expect((await post(object, { repository, guests })).status).toBe(200);
    }
    expect(repository.recordGuestCheckout).not.toHaveBeenCalled();
    expect(guests.sendPurchaseSteps).not.toHaveBeenCalled();
  });

  it("still answers recorded when the steps email fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const guests: GuestPurchaseMailer = { sendPurchaseSteps: vi.fn(async () => { throw new Error("resend down"); }) };
    const response = await post(guestSession(), { guests });
    expect(await response.json()).toEqual({ received: true, outcome: "recorded" });
  });

  it("records the checkout without sending the email when no mailer is configured", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const repository = fakeEnrollmentRepository();
    const response = await post(guestSession(), { repository });
    expect(await response.json()).toEqual({ received: true, outcome: "recorded" });
    expect(repository.recordGuestCheckout).toHaveBeenCalled();
  });

  it("is safe to replay: the same event twice records the same session and sends with the same idempotency key", async () => {
    const repository = fakeEnrollmentRepository();
    const guests = fakeGuests();
    const checkoutEvent = guestSession();
    expect((await post(checkoutEvent, { repository, guests })).status).toBe(200);
    expect((await post(checkoutEvent, { repository, guests })).status).toBe(200);
    expect(vi.mocked(repository.recordGuestCheckout).mock.calls.map(([call]) => call.sessionId)).toEqual(["cs_guest_1", "cs_guest_1"]);
    expect(vi.mocked(guests.sendPurchaseSteps).mock.calls.map(([call]) => (call as Parameters<GuestPurchaseMailer["sendPurchaseSteps"]>[0]).sessionId)).toEqual(["cs_guest_1", "cs_guest_1"]);
  });
});
