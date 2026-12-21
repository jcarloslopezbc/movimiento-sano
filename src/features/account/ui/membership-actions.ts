"use server";

import { revalidatePath } from "next/cache";

import { createStripePaymentGateway, readStripeEnv } from "@/features/enrollment/infrastructure/stripe-payment-gateway";
import { accessToday } from "@/features/workout-session/domain/today";
import { MEMBERSHIPS_UNAVAILABLE, membershipsEnabled } from "@/shared/infrastructure/memberships-enabled";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";
import { createServiceSupabase } from "@/shared/infrastructure/supabase/service";

import { type SetAutoRenewResult, setAutoRenew } from "../application/set-auto-renew";
import { createSupabaseSubscriptionStore } from "../infrastructure/supabase-account-reader";

export type AutoRenewState = { message?: string };

const MESSAGES: Record<Exclude<SetAutoRenewResult, "updated">, string> = {
  unauthenticated: "Inicia sesión de nuevo para cambiar tu renovación.",
  not_found: "No encontramos esa membresía.",
  not_active: "Esa suscripción ya no está activa, así que no hay nada que cambiar.",
  unavailable: "No pudimos cambiar la renovación. Inténtalo de nuevo en unos minutos.",
};

// The switch of an active subscription: asks Stripe to cancel at the period end (or to keep
// renewing), then records it so the page shows it at once. Her access is not touched.
export async function setAutoRenewFormAction(_previous: AutoRenewState, formData: FormData): Promise<AutoRenewState> {
  if (!membershipsEnabled()) return { message: MEMBERSHIPS_UNAVAILABLE };
  const membershipId = formData.get("membershipId");
  const env = readStripeEnv();
  if (!env) {
    console.error("Subscriptions are not configured: set STRIPE_SECRET_KEY");
    return { message: MESSAGES.unavailable };
  }
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getUser();
  const result = await setAutoRenew(
    {
      store: createSupabaseSubscriptionStore(supabase, createServiceSupabase()),
      billing: createStripePaymentGateway(env),
      today: accessToday(),
    },
    { userId: data.user?.id ?? null, membershipId: typeof membershipId === "string" ? membershipId : "", autoRenew: formData.get("autoRenew") === "true" },
  );
  if (result === "updated") {
    revalidatePath("/app/cuenta");
    return {};
  }
  return { message: MESSAGES[result] };
}
