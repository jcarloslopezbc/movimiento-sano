"use server";

import { redirect } from "next/navigation";

import { createStripePaymentGateway, readStripeEnv } from "@/features/enrollment/infrastructure/stripe-payment-gateway";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { startReviewCheckout } from "../application/start-review-checkout";
import { createReviewSettingsReader } from "../infrastructure/supabase-review-settings";

export type ReviewCheckoutState = { message?: string };

const MESSAGES = {
  unauthenticated: "Tu sesión terminó. Entra de nuevo para pagar.",
  not_on_sale: "Por ahora las revisiones no están a la venta.",
  unavailable: "No pudimos abrir el pago. Intenta de nuevo en un momento.",
} as const;

// Pays one technique review by card (odd/tasks/e15-technique-review.md S1-S3): redirects to Stripe
// Checkout, or returns why it cannot. The buyer is the signed-in user; the price is the stored one.
export async function startReviewCheckoutAction(): Promise<ReviewCheckoutState> {
  const env = readStripeEnv();
  if (!env?.appUrl) {
    console.error("Card checkout is not configured: set STRIPE_SECRET_KEY and APP_URL");
    return { message: MESSAGES.unavailable };
  }
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getUser();
  const result = await startReviewCheckout(
    {
      settings: createReviewSettingsReader(supabase),
      gateway: createStripePaymentGateway(env),
      successUrl: `${env.appUrl}/app/revisiones?pago=exito`,
      cancelUrl: `${env.appUrl}/app/revisiones`,
    },
    { userId: data.user?.id ?? null },
  );
  if (result.status === "redirect") redirect(result.url);
  return { message: MESSAGES[result.status] };
}
