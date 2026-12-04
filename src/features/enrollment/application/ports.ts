import type { CheckoutOffer, PaymentEvent } from "../domain/checkout";

// What the enrollment use cases need from storage (Supabase in production).
// Reads and writes throw when storage fails.
export interface EnrollmentRepository {
  // The offer whether or not it is on sale (check `isActive`); null when it does not exist or
  // the caller may not see it (a student sees only active offers of published programs).
  getOffer(offerId: string): Promise<CheckoutOffer | null>;
  // First block the caller can still buy in the program; null when nothing is left to buy.
  nextPurchasableBlock(programId: string): Promise<number | null>;
  // Records a Checkout Session and grants it when paid; safe to repeat for the same session.
  recordCheckout(checkout: { sessionId: string; userId: string; offerId: string; amountMxn: number; paid: boolean }): Promise<void>;
}

export type CheckoutSessionRequest = {
  userId: string;
  offer: CheckoutOffer;
  successUrl: string;
  cancelUrl: string;
};

export type WebhookParse = { status: "invalid_signature" } | { status: "event"; event: PaymentEvent };

// The payment provider (Stripe, spec §2). Use cases never see its SDK.
export interface PaymentGateway {
  // Starts a hosted card checkout; throws when the provider is unavailable.
  createCheckoutSession(request: CheckoutSessionRequest): Promise<{ url: string }>;
  // Verifies the provider's signature over the raw body and reads the event.
  parseWebhook(rawBody: string, signature: string | null): WebhookParse;
}

// The database refused a checkout for good (invalid or contradictory data): retrying cannot help,
// so the webhook answers 2xx and staff refund it.
export class CheckoutRejectedError extends Error {
  constructor(reason: string, options?: ErrorOptions) {
    super(`The checkout was refused: ${reason}`, options);
    this.name = "CheckoutRejectedError";
  }
}
