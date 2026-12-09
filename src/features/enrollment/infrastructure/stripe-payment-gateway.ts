import "server-only";

import Stripe from "stripe";

import { periodLabel } from "@/features/membership/domain/membership";

import { CHECKOUT_CURRENCY, type CompletedCheckout, type PaymentEvent, REVIEW_PRODUCT_NAME, toCents } from "../domain/checkout";
import type { PaymentGateway } from "../application/ports";

// PaymentGateway over Stripe Checkout (https://docs.stripe.com/payments/checkout): one-time card
// payments in MXN. The keys are server-only and never logged.

export type StripeEnv = { secretKey: string; webhookSecret: string | null; appUrl: string | null };

// Null when the server has no secret key: checkout is then unavailable. The webhook secret
// (from the Stripe dashboard or `stripe listen`) and the public base URL for the return pages
// are checked where they are used.
export function readStripeEnv(source: Record<string, string | undefined> = process.env): StripeEnv | null {
  const secretKey = source.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) return null;
  return {
    secretKey,
    webhookSecret: source.STRIPE_WEBHOOK_SECRET?.trim() || null,
    appUrl: source.APP_URL?.trim().replace(/\/+$/, "") || null,
  };
}

// Marks the sessions this app creates, so a session of another integration on the same Stripe
// account is never granted.
export const CHECKOUT_SOURCE = "guia-anual";
// Marks the sessions that pay for a technique review instead of an offer.
const REVIEW_KIND = "technique_review";
// Marks the sessions that pay a prepaid membership price (odd/tasks/e18-membership.md S3).
const MEMBERSHIP_KIND = "membership";

function toPaymentEvent(session: Stripe.Checkout.Session): PaymentEvent | null {
  const userId = session.client_reference_id;
  // The buyer comes from the session this app created; without it it is not ours to grant.
  if (!userId || session.metadata?.user_id !== userId || session.metadata?.source !== CHECKOUT_SOURCE) return null;
  const paid = {
    sessionId: session.id,
    userId,
    amountCents: session.amount_total ?? -1,
    quotedCents: /^\d+$/.test(session.metadata?.price_cents ?? "") ? Number(session.metadata?.price_cents) : -1,
    currency: session.currency ?? "",
    paid: session.payment_status === "paid",
  };
  if (session.metadata?.kind === REVIEW_KIND) return { type: "review_checkout_completed", checkout: paid };
  if (session.metadata?.kind === MEMBERSHIP_KIND) {
    const priceId = session.metadata?.price_id;
    return priceId ? { type: "membership_checkout_completed", checkout: { ...paid, priceId } } : null;
  }
  const offerId = session.metadata?.offer_id;
  if (!offerId) return null;
  const checkout: CompletedCheckout = { ...paid, offerId };
  return { type: "checkout_completed", checkout };
}

export function createStripePaymentGateway(env: Pick<StripeEnv, "secretKey" | "webhookSecret">, client?: Stripe): PaymentGateway {
  const stripe = client ?? new Stripe(env.secretKey);

  return {
    async createCheckoutSession({ userId, offer, successUrl, cancelUrl }) {
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        // Cards only (L11). Stripe SDK 23 replaced `payment_method_types` with this filter.
        allowed_payment_method_types: ["card"],
        client_reference_id: userId,
        metadata: { source: CHECKOUT_SOURCE, user_id: userId, offer_id: offer.id, price_cents: String(toCents(offer.priceMxn)) },
        line_items: [
          {
            quantity: 1,
            price_data: { currency: CHECKOUT_CURRENCY, unit_amount: toCents(offer.priceMxn), product_data: { name: offer.title } },
          },
        ],
        success_url: successUrl,
        cancel_url: cancelUrl,
      });
      if (!session.url) throw new Error("Stripe returned a Checkout Session without a URL");
      return { url: session.url };
    },

    async createReviewCheckoutSession({ userId, priceMxn, successUrl, cancelUrl }) {
      const cents = toCents(priceMxn);
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        // Cards only (odd/tasks/e15-technique-review.md S3).
        allowed_payment_method_types: ["card"],
        client_reference_id: userId,
        metadata: { source: CHECKOUT_SOURCE, kind: REVIEW_KIND, user_id: userId, price_cents: String(cents) },
        line_items: [{ quantity: 1, price_data: { currency: CHECKOUT_CURRENCY, unit_amount: cents, product_data: { name: REVIEW_PRODUCT_NAME } } }],
        success_url: successUrl,
        cancel_url: cancelUrl,
      });
      if (!session.url) throw new Error("Stripe returned a Checkout Session without a URL");
      return { url: session.url };
    },

    async createMembershipCheckoutSession({ userId, price, successUrl, cancelUrl }) {
      const cents = toCents(price.priceMxn);
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        // Cards only: transfers have their own flow (odd/tasks/e18-membership.md S3).
        allowed_payment_method_types: ["card"],
        client_reference_id: userId,
        metadata: { source: CHECKOUT_SOURCE, kind: MEMBERSHIP_KIND, user_id: userId, price_id: price.id, price_cents: String(cents) },
        line_items: [
          {
            quantity: 1,
            price_data: { currency: CHECKOUT_CURRENCY, unit_amount: cents, product_data: { name: `${price.planTitle} · ${periodLabel(price.period)}` } },
          },
        ],
        success_url: successUrl,
        cancel_url: cancelUrl,
      });
      if (!session.url) throw new Error("Stripe returned a Checkout Session without a URL");
      return { url: session.url };
    },

    parseWebhook(rawBody, signature) {
      if (!env.webhookSecret) throw new Error("STRIPE_WEBHOOK_SECRET is not set");
      if (!signature) return { status: "invalid_signature" };

      let event: Stripe.Event;
      try {
        event = Stripe.webhooks.constructEvent(rawBody, signature, env.webhookSecret);
      } catch {
        return { status: "invalid_signature" };
      }

      if (event.type !== "checkout.session.completed") return { status: "event", event: { type: "ignored" } };
      const parsed = toPaymentEvent(event.data.object);
      if (!parsed) {
        console.error(`Stripe session ${event.data.object.id} has no buyer or offer metadata; nothing granted`);
        return { status: "event", event: { type: "ignored" } };
      }
      return { status: "event", event: parsed };
    },
  };
}
