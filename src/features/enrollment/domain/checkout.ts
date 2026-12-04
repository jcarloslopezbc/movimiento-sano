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
  currency: string;
  paid: boolean;
};

export type PaymentEvent = { type: "checkout_completed"; checkout: CompletedCheckout } | { type: "ignored" };

// The paid amount must be the offer's price in MXN (R1-001): Stripe's own report is compared with
// the offer the server priced the session from, never trusted on its own.
export function paidTheOfferPrice(checkout: CompletedCheckout, offer: CheckoutOffer): boolean {
  return checkout.currency.toLowerCase() === CHECKOUT_CURRENCY && checkout.amountCents === toCents(offer.priceMxn);
}
