import "server-only";

import { receivePaymentEvent } from "../application/receive-payment-event";
import type { EnrollmentRepository, GuestPurchaseMailer, PaymentGateway, ReviewPaymentRecorder } from "../application/ports";

// Stripe webhook endpoint (S3): 400 for a bad signature, 500 when something failed here so Stripe
// retries, 200 otherwise (an event we deliberately do not act on must not be retried forever).
export async function handleStripeWebhook(
  request: Request,
  deps: { repository: EnrollmentRepository; gateway: PaymentGateway; reviews: ReviewPaymentRecorder; guests?: GuestPurchaseMailer },
): Promise<Response> {
  // The signature covers the exact bytes: read the raw text, never a parsed body.
  const rawBody = await request.text();
  try {
    const outcome = await receivePaymentEvent(deps, rawBody, request.headers.get("stripe-signature"));
    if (outcome === "invalid_signature") return new Response("Invalid signature", { status: 400 });
    return Response.json({ received: true, outcome });
  } catch (error) {
    console.error("Stripe webhook failed", error);
    return new Response("Webhook failed", { status: 500 });
  }
}
