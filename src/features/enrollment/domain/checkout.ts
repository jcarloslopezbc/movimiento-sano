// What a card purchase needs to know about an offer and about Stripe's report of a payment.
// Pure, no I/O.

import type { MembershipPaymentType, MembershipPeriod } from "@/features/membership/domain/membership";

export type CheckoutOffer = {
  id: string;
  programId: string;
  title: string;
  priceMxn: number;
  accessMonths: number;
  // On sale: staff keep inactive offers but nobody can buy them.
  isActive: boolean;
};

export const CHECKOUT_CURRENCY = "mxn";

// Product name on the Stripe page and receipt for one technique review.
export const REVIEW_PRODUCT_NAME = "Revisión de técnica";

// Stripe takes the smallest unit (centavos); prices are numeric(10, 2), so this is exact.
export function toCents(priceMxn: number): number {
  return Math.round(priceMxn * 100);
}

// A completed Checkout Session as the webhook reports it.
export type CompletedCheckout = {
  sessionId: string;
  userId: string;
  offerId: string;
  amountCents: number;
  // The price in centavos the server quoted when it created the session (session metadata, set
  // only by this app); -1 when absent.
  quotedCents: number;
  currency: string;
  paid: boolean;
};

// A completed Checkout Session that paid a guest purchase on the landing
// (odd/tasks/app-launch-sale.md T2): the buyer's email is her identity until she creates her
// account with it, so no user id is attached yet.
export type CompletedGuestCheckout = {
  sessionId: string;
  buyerEmail: string;
  offerId: string;
  amountCents: number;
  // The price in centavos the server quoted when it created the session (session metadata, set
  // only by this app); -1 when absent.
  quotedCents: number;
  currency: string;
  paid: boolean;
};

// A completed Checkout Session that paid for one technique review (odd/tasks/e15-technique-review.md S1, S3).
export type CompletedReviewCheckout = Omit<CompletedCheckout, "offerId">;

// A completed Checkout Session that paid a prepaid membership price (odd/tasks/e18-membership.md S3).
export type CompletedMembershipCheckout = Omit<CompletedCheckout, "offerId"> & { priceId: string };

// A membership price as checkout needs it: `isActive` is true only when both the price and its plan
// are on sale (a student reads nothing else).
export type MembershipCheckoutPrice = {
  id: string;
  planId: string;
  planTitle: string;
  period: MembershipPeriod;
  paymentType: MembershipPaymentType;
  priceMxn: number;
  isActive: boolean;
};

// A paid invoice of an auto-renewing membership subscription (odd/tasks/e18-membership.md S4), as the
// webhook reports it. Buyer, price and quote come from the subscription metadata this app set.
export type PaidSubscriptionInvoice = {
  invoiceId: string;
  subscriptionId: string;
  customerId: string | null;
  userId: string;
  priceId: string;
  amountCents: number;
  // The price in centavos quoted when the subscription was created (its metadata).
  quotedCents: number;
  currency: string;
  // Last day of access (YYYY-MM-DD, Mexico City): the day the paid period ends and the next invoice is due.
  periodEnd: string;
};

export type FailedSubscriptionInvoice = {
  invoiceId: string;
  subscriptionId: string;
  customerId: string | null;
};

export type PaymentEvent =
  | { type: "checkout_completed"; checkout: CompletedCheckout }
  | { type: "subscription_invoice_paid"; invoice: PaidSubscriptionInvoice }
  // Stripe could not collect a renewal charge (T8: S1): no buyer, price or amount — the charge
  // failed, so nothing is granted or recorded from it, only enough ids to find the membership and
  // warn its owner.
  | { type: "subscription_invoice_failed"; invoice: FailedSubscriptionInvoice }
  // The subscription renews (true) or stops renewing (false); access lasts until the paid period ends.
  | { type: "subscription_auto_renew"; subscriptionId: string; autoRenew: boolean }
  | { type: "membership_checkout_completed"; checkout: CompletedMembershipCheckout }
  | { type: "review_checkout_completed"; checkout: CompletedReviewCheckout }
  | { type: "guest_checkout_completed"; checkout: CompletedGuestCheckout }
  // A paid guest session whose buyer email could not be determined anywhere: it can never be
  // claimed, so it is logged and answered without recording (odd/tasks/app-launch-sale.md T6).
  | { type: "guest_checkout_unclaimable"; sessionId: string }
  | { type: "ignored" };

// The paid amount must be the price the server quoted when it created the session, in MXN
// (R1-001): a staff price change while the student is on the Stripe page does not refuse a correct
// payment, and Stripe's report is never trusted on its own.
export function paidTheQuotedPrice(checkout: Pick<CompletedCheckout, "currency" | "quotedCents" | "amountCents">): boolean {
  return (
    checkout.currency.toLowerCase() === CHECKOUT_CURRENCY && checkout.quotedCents >= 0 && checkout.amountCents === checkout.quotedCents
  );
}
