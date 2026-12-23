import "server-only";

import Stripe from "stripe";

import { periodLabel, periodMonths } from "@/features/membership/domain/membership";

import { CHECKOUT_CURRENCY, type CompletedCheckout, type FailedSubscriptionInvoice, type PaymentEvent, REVIEW_PRODUCT_NAME, toCents } from "../domain/checkout";
import type { PaymentGateway } from "../application/ports";

// PaymentGateway over Stripe Checkout (https://docs.stripe.com/payments/checkout): one-time card
// payments in MXN. The keys are server-only and never logged.

export type StripeEnv = { secretKey: string; webhookSecret: string | null; appUrl: string | null; landingUrl: string };

// The launch landing the guest payment pages live on (odd/tasks/app-launch-sale.md L4, T6);
// staging may point elsewhere.
export const DEFAULT_LANDING_URL = "https://www.lauravizcaya.com";

// The landing base URL (T5, T6): the thanks, cancel and transfer-instructions pages live under
// `<LANDING_URL>/lanzamiento`. The launch landing by default, trimmed.
export function readLandingUrl(source: Record<string, string | undefined> = process.env): string {
  return source.LANDING_URL?.trim().replace(/\/+$/, "") || DEFAULT_LANDING_URL;
}

// Null when the server has no secret key: checkout is then unavailable. The webhook secret
// (from the Stripe dashboard or `stripe listen`) and the public base URLs for the return pages
// are checked where they are used.
export function readStripeEnv(source: Record<string, string | undefined> = process.env): StripeEnv | null {
  const secretKey = source.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) return null;
  return {
    secretKey,
    webhookSecret: source.STRIPE_WEBHOOK_SECRET?.trim() || null,
    appUrl: source.APP_URL?.trim().replace(/\/+$/, "") || null,
    landingUrl: readLandingUrl(source),
  };
}

// Marks the sessions this app creates, so a session of another integration on the same Stripe
// account is never granted.
export const CHECKOUT_SOURCE = "guia-anual";
// Marks the sessions that pay for a technique review instead of an offer.
const REVIEW_KIND = "technique_review";
// Marks the sessions that pay a prepaid membership price (odd/tasks/e18-membership.md S3).
const MEMBERSHIP_KIND = "membership";
// Marks the checkouts and subscriptions of an auto-renewing membership (S4). Its metadata is on
// the session, on the subscription and (as a snapshot) on each invoice.
const SUBSCRIPTION_KIND = "membership_subscription";
// Dates are the student's: access ends on a day of the Mexico City calendar (like `access_today`).
const ACCESS_TIME_ZONE = "America/Mexico_City";

// Stripe's `period.end` is the instant the next period starts, and the renewal is charged soon after
// it. Access lasts through that day (not the day before), so a member never loses it for the hours
// between the end of a period and the invoice of the next. YYYY-MM-DD in Mexico City.
function lastAccessDay(periodEndSeconds: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ACCESS_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(periodEndSeconds * 1000));
}

function idOf(value: string | { id: string } | null | undefined): string | null {
  return typeof value === "string" ? value : (value?.id ?? null);
}

// Our subscription metadata (source, kind, buyer, price, quote); null for any other subscription of
// the Stripe account.
function ownSubscriptionMetadata(metadata: Stripe.Metadata | null | undefined) {
  if (metadata?.source !== CHECKOUT_SOURCE || metadata.kind !== SUBSCRIPTION_KIND) return null;
  const { user_id: userId, price_id: priceId, price_cents: quote } = metadata;
  if (!userId || !priceId || !/^\d+$/.test(quote ?? "")) return null;
  return { userId, priceId, quotedCents: Number(quote) };
}

function toInvoiceEvent(invoice: Stripe.Invoice): PaymentEvent | null {
  const details = invoice.parent?.subscription_details;
  const own = ownSubscriptionMetadata(details?.metadata);
  const subscriptionId = idOf(details?.subscription);
  const periodEnd = Math.max(0, ...invoice.lines.data.map((line) => line.period.end));
  if (!own || !subscriptionId || periodEnd === 0) return null;
  return {
    type: "subscription_invoice_paid",
    invoice: {
      invoiceId: invoice.id,
      subscriptionId,
      customerId: idOf(invoice.customer),
      ...own,
      amountCents: invoice.amount_paid,
      currency: invoice.currency,
      periodEnd: lastAccessDay(periodEnd),
    },
  };
}

// A failed charge of a membership subscription (T8: S1): only the ids needed to find the
// membership and warn its owner. Anything unreadable is ignored, never an error, and the
// membership lookup (not our metadata, which Stripe may not expand here) is what keeps foreign
// subscriptions out.
function toInvoiceFailedEvent(invoice: Stripe.Invoice): PaymentEvent | null {
  const details = invoice.parent?.subscription_details;
  const subscriptionId = idOf(details?.subscription);
  if (!subscriptionId) return null;
  const failed: FailedSubscriptionInvoice = {
    invoiceId: invoice.id,
    subscriptionId,
    customerId: idOf(invoice.customer),
  };
  return { type: "subscription_invoice_failed", invoice: failed };
}

// Stripe gave up on these: they never renew again whatever `cancel_at_period_end` says.
const DEAD_SUBSCRIPTION_STATUSES: readonly string[] = ["canceled", "unpaid", "incomplete_expired"];

function toAutoRenewEvent(subscription: Stripe.Subscription, deleted: boolean): PaymentEvent | null {
  if (!ownSubscriptionMetadata(subscription.metadata)) return null;
  const autoRenew = !deleted && !subscription.cancel_at_period_end && !DEAD_SUBSCRIPTION_STATUSES.includes(subscription.status);
  return { type: "subscription_auto_renew", subscriptionId: subscription.id, autoRenew };
}

function toPaymentEvent(session: Stripe.Checkout.Session): PaymentEvent | null {
  // A subscription Checkout grants nothing: its paid invoice does (`invoice.paid`).
  if (session.mode === "subscription") return { type: "ignored" };
  // The buyer comes from the session this app created; without it it is not ours to grant.
  if (session.metadata?.source !== CHECKOUT_SOURCE) return null;
  const paid = {
    sessionId: session.id,
    amountCents: session.amount_total ?? -1,
    quotedCents: /^\d+$/.test(session.metadata?.price_cents ?? "") ? Number(session.metadata?.price_cents) : -1,
    currency: session.currency ?? "",
    paid: session.payment_status === "paid",
  };
  const offerId = session.metadata?.offer_id;
  const kind = session.metadata?.kind;
  const namesUser = Boolean(session.client_reference_id) || Boolean(session.metadata?.user_id);

  // A guest checkout (odd/tasks/app-launch-sale.md T2, T6): a session without any user, no matter
  // the kind — a guest session carries the offer it paid for. The buyer email comes from the form
  // (the landing transfer dialog used to post it), or from what Stripe collected on the payment
  // page when the form sent none (T6, S6).
  if (!namesUser) {
    if (!offerId || kind === REVIEW_KIND || kind === MEMBERSHIP_KIND) return null;
    const buyerEmail = session.metadata?.buyer_email || session.customer_details?.email || session.customer_email || null;
    if (!buyerEmail) return { type: "guest_checkout_unclaimable", sessionId: session.id };
    return { type: "guest_checkout_completed", checkout: { ...paid, buyerEmail, offerId } };
  }
  // A session that both names a user and carries a buyer email is a shape this app never creates.
  if (session.metadata?.buyer_email) return null;
  const userId = session.client_reference_id;
  if (!userId || session.metadata?.user_id !== userId) return null;
  if (kind === REVIEW_KIND) return { type: "review_checkout_completed", checkout: { ...paid, userId } };
  if (kind === MEMBERSHIP_KIND) {
    const priceId = session.metadata?.price_id;
    return priceId ? { type: "membership_checkout_completed", checkout: { ...paid, userId, priceId } } : null;
  }
  if (!offerId) return null;
  const checkout: CompletedCheckout = { ...paid, userId, offerId };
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

    async createGuestCheckoutSession({ email, offer, successUrl, cancelUrl }) {
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        // Cards only (L11). Stripe SDK 23 replaced `payment_method_types` with this filter.
        allowed_payment_method_types: ["card"],
        // No user and no client_reference_id yet (odd/tasks/app-launch-sale.md L4). The email is
        // optional now (T6, S6): when the card form sends none, Stripe Checkout collects it on the
        // payment page, so it is set as the customer email and metadata only when present.
        ...(email ? { customer_email: email } : {}),
        metadata: {
          source: CHECKOUT_SOURCE,
          offer_id: offer.id,
          price_cents: String(toCents(offer.priceMxn)),
          ...(email ? { buyer_email: email } : {}),
        },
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

    async createMembershipSubscriptionSession({ userId, price, successUrl, cancelUrl }) {
      const cents = toCents(price.priceMxn);
      const metadata = { source: CHECKOUT_SOURCE, kind: SUBSCRIPTION_KIND, user_id: userId, price_id: price.id, price_cents: String(cents) };
      const session = await stripe.checkout.sessions.create({
        mode: "subscription",
        allowed_payment_method_types: ["card"],
        client_reference_id: userId,
        metadata,
        // The invoices of the subscription carry this metadata (their `parent`), which is how the
        // webhook knows the buyer, the price and the quote.
        subscription_data: { metadata },
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: CHECKOUT_CURRENCY,
              unit_amount: cents,
              recurring: price.period === "annual" ? { interval: "year", interval_count: 1 } : { interval: "month", interval_count: periodMonths(price.period) },
              product_data: { name: `${price.planTitle} · ${periodLabel(price.period)}` },
            },
          },
        ],
        success_url: successUrl,
        cancel_url: cancelUrl,
      });
      if (!session.url) throw new Error("Stripe returned a Checkout Session without a URL");
      return { url: session.url };
    },

    async setSubscriptionAutoRenew(subscriptionId, autoRenew) {
      await stripe.subscriptions.update(subscriptionId, { cancel_at_period_end: !autoRenew });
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

      if (event.type === "invoice.paid") return { status: "event", event: toInvoiceEvent(event.data.object) ?? { type: "ignored" } };
      if (event.type === "invoice.payment_failed") return { status: "event", event: toInvoiceFailedEvent(event.data.object) ?? { type: "ignored" } };
      if (event.type === "customer.subscription.updated") return { status: "event", event: toAutoRenewEvent(event.data.object, false) ?? { type: "ignored" } };
      if (event.type === "customer.subscription.deleted") return { status: "event", event: toAutoRenewEvent(event.data.object, true) ?? { type: "ignored" } };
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
