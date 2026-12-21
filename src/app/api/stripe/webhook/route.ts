import { connection } from "next/server";

import { createStripePaymentGateway, readStripeEnv } from "@/features/enrollment/infrastructure/stripe-payment-gateway";
import { createResendGuestPurchaseMailer } from "@/features/enrollment/infrastructure/resend-guest-purchase-mailer";
import { readResendEnv } from "@/features/enrollment/infrastructure/resend-transfer-mailer";
import { createSupabaseEnrollmentRepository } from "@/features/enrollment/infrastructure/supabase-enrollment-repository";
import { handleStripeWebhook } from "@/features/enrollment/ui/stripe-webhook";
import { createReviewPaymentRecorder } from "@/features/technique-review/infrastructure/supabase-review-payments";
import { createServiceSupabase } from "@/shared/infrastructure/supabase/service";

// Stripe calls this with each event (spec §5.1 step 2). Configure the endpoint in the Stripe
// dashboard (or `stripe listen --forward-to localhost:3000/api/stripe/webhook`) for
// `checkout.session.completed`, `invoice.paid`, `customer.subscription.updated` and
// `customer.subscription.deleted` (membership subscriptions, odd/tasks/e18-membership.md S4), and set
// STRIPE_WEBHOOK_SECRET to its signing secret. Guest card purchases from the landing
// (odd/tasks/app-launch-sale.md T2) arrive on the same endpoint and record a payment without a user.
export async function POST(request: Request) {
  await connection();
  const env = readStripeEnv();
  if (!env?.webhookSecret) {
    console.error("Stripe webhook is not configured: set STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET");
    return new Response("Webhook not configured", { status: 500 });
  }
  const service = createServiceSupabase();
  // The steps email of a guest purchase (odd/tasks/app-launch-sale.md T2); without Resend or the
  // app URL the webhook skips it (the receive use case logs the skip).
  const resend = readResendEnv();
  const guests = resend && env.appUrl ? createResendGuestPurchaseMailer(resend, `${env.appUrl}/registro`) : undefined;
  return handleStripeWebhook(request, {
    gateway: createStripePaymentGateway(env),
    repository: createSupabaseEnrollmentRepository(service),
    reviews: createReviewPaymentRecorder(service),
    guests,
  });
}
