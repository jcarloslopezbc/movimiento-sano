"use server";

import { redirect } from "next/navigation";

import { MEMBERSHIPS_UNAVAILABLE, membershipsEnabled } from "@/shared/infrastructure/memberships-enabled";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { requestMembershipTransfer } from "../application/request-membership-transfer";
import { startMembershipCheckout } from "../application/start-membership-checkout";
import { startMembershipSubscription } from "../application/start-membership-subscription";
import { transferRefusalMessage } from "../domain/storefront";
import { createResendTransferMailer, readResendEnv } from "../infrastructure/resend-transfer-mailer";
import { createStripePaymentGateway, readStripeEnv } from "../infrastructure/stripe-payment-gateway";
import { createSupabaseEnrollmentRepository } from "../infrastructure/supabase-enrollment-repository";
import type { PurchaseState } from "./purchase-actions";

const CARD_UNAVAILABLE = "No pudimos abrir el pago con tarjeta. Inténtalo de nuevo en unos minutos.";

function priceIdOf(formData: FormData): string {
  const value = formData.get("priceId");
  return typeof value === "string" ? value : "";
}

// "Pagar con tarjeta" on a membership price: redirects to Stripe Checkout (prepaid, one payment),
// or says why it cannot. Only the price id comes from the form; the amount is the stored price.
export async function payMembershipByCardFormAction(_previous: PurchaseState, formData: FormData): Promise<PurchaseState> {
  if (!membershipsEnabled()) return { message: MEMBERSHIPS_UNAVAILABLE };
  const env = readStripeEnv();
  if (!env?.appUrl) {
    console.error("Card checkout is not configured: set STRIPE_SECRET_KEY and APP_URL");
    return { message: CARD_UNAVAILABLE };
  }
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getUser();
  const result = await startMembershipCheckout(
    {
      repository: createSupabaseEnrollmentRepository(supabase),
      gateway: createStripePaymentGateway(env),
      // Stripe fills in {CHECKOUT_SESSION_ID} on the redirect; the same return pages as programs.
      successUrl: `${env.appUrl}/app/compra/exito?session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${env.appUrl}/app/compra/cancelada`,
    },
    { userId: data.user?.id ?? null, priceId: priceIdOf(formData) },
  );
  if (result.status === "redirect") redirect(result.url);
  return {
    message: result.status === "unavailable" ? CARD_UNAVAILABLE : transferRefusalMessage(result.status),
  };
}

// "Suscribirme" on an auto-renewing membership price: redirects to Stripe Checkout in subscription
// mode, or says why it cannot. Only the price id comes from the form; the amount is the stored price.
export async function subscribeToMembershipFormAction(_previous: PurchaseState, formData: FormData): Promise<PurchaseState> {
  if (!membershipsEnabled()) return { message: MEMBERSHIPS_UNAVAILABLE };
  const env = readStripeEnv();
  if (!env?.appUrl) {
    console.error("Card checkout is not configured: set STRIPE_SECRET_KEY and APP_URL");
    return { message: CARD_UNAVAILABLE };
  }
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getUser();
  const result = await startMembershipSubscription(
    {
      repository: createSupabaseEnrollmentRepository(supabase),
      gateway: createStripePaymentGateway(env),
      // A subscription is recorded by its invoice, not by this session: the page cannot look the payment up by session id.
      successUrl: `${env.appUrl}/app/compra/exito?kind=subscription`,
      cancelUrl: `${env.appUrl}/app/compra/cancelada`,
    },
    { userId: data.user?.id ?? null, priceId: priceIdOf(formData) },
  );
  if (result.status === "redirect") redirect(result.url);
  return {
    message: result.status === "unavailable" ? CARD_UNAVAILABLE : transferRefusalMessage(result.status),
  };
}

// "Pagar por transferencia" on a membership price: registers a pending transfer and shows its
// instructions page.
export async function requestMembershipTransferFormAction(_previous: PurchaseState, formData: FormData): Promise<PurchaseState> {
  if (!membershipsEnabled()) return { message: MEMBERSHIPS_UNAVAILABLE };
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getUser();
  const resend = readResendEnv();
  const result = await requestMembershipTransfer(
    { repository: createSupabaseEnrollmentRepository(supabase), mailer: resend ? createResendTransferMailer(resend) : undefined },
    { userId: data.user?.id ?? null, email: data.user?.email ?? null, priceId: priceIdOf(formData) },
  );
  if (result.status === "requested") redirect(`/app/compra/transferencia/${encodeURIComponent(result.reference)}`);
  return { message: transferRefusalMessage(result.status) };
}
