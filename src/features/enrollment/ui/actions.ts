"use server";

import { redirect } from "next/navigation";

import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { startCardCheckout } from "../application/start-card-checkout";
import { createStripePaymentGateway, readStripeEnv } from "../infrastructure/stripe-payment-gateway";
import { createSupabaseEnrollmentRepository } from "../infrastructure/supabase-enrollment-repository";

export type CheckoutActionResult = { status: "unauthenticated" | "not_on_sale" | "nothing_to_buy" | "unavailable" };

// Pays one offer by card: redirects to Stripe Checkout, or returns why it cannot. Only the offer
// id comes from the caller; the student is the signed-in user, and price and access come from the
// stored offer. Return pages live under /app (built by the student screens).
export async function startCardCheckoutAction(offerId: string): Promise<CheckoutActionResult> {
  const env = readStripeEnv();
  if (!env?.appUrl) {
    console.error("Card checkout is not configured: set STRIPE_SECRET_KEY and APP_URL");
    return { status: "unavailable" };
  }

  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getUser();

  const result = await startCardCheckout(
    {
      repository: createSupabaseEnrollmentRepository(supabase),
      gateway: createStripePaymentGateway(env),
      // Stripe fills in {CHECKOUT_SESSION_ID} on the redirect.
      successUrl: `${env.appUrl}/app/compra/exito?session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${env.appUrl}/app/compra/cancelada`,
    },
    { userId: data.user?.id ?? null, offerId },
  );

  if (result.status === "redirect") redirect(result.url);
  return { status: result.status };
}
