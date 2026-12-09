// What a card purchase needs to know about an offer and about Stripe's report of a payment.
// Pure, no I/O.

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

// A completed Checkout Session that paid for one technique review (odd/tasks/e15-technique-review.md S1, S3).
export type CompletedReviewCheckout = Omit<CompletedCheckout, "offerId">;

export type PaymentEvent =
  | { type: "checkout_completed"; checkout: CompletedCheckout }
  | { type: "review_checkout_completed"; checkout: CompletedReviewCheckout }
  | { type: "ignored" };

// The paid amount must be the price the server quoted when it created the session, in MXN
// (R1-001): a staff price change while the student is on the Stripe page does not refuse a correct
// payment, and Stripe's report is never trusted on its own.
export function paidTheQuotedPrice(checkout: Pick<CompletedCheckout, "currency" | "quotedCents" | "amountCents">): boolean {
  return (
    checkout.currency.toLowerCase() === CHECKOUT_CURRENCY && checkout.quotedCents >= 0 && checkout.amountCents === checkout.quotedCents
  );
}
