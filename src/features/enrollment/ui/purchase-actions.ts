"use server";

import { redirect } from "next/navigation";

import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { requestTransfer } from "../application/request-transfer";
import { createResendTransferMailer, readResendEnv } from "../infrastructure/resend-transfer-mailer";
import { transferRefusalMessage } from "../domain/storefront";
import { createSupabaseEnrollmentRepository } from "../infrastructure/supabase-enrollment-repository";
import { startCardCheckoutAction } from "./actions";

// What a purchase form shows after its Server Action: the reason it could not continue.
export type PurchaseState = { message?: string };

function offerIdOf(formData: FormData): string {
  const value = formData.get("offerId");
  return typeof value === "string" ? value : "";
}

// "Pagar con tarjeta": redirects to Stripe Checkout, or says why it cannot.
export async function payByCardFormAction(_previous: PurchaseState, formData: FormData): Promise<PurchaseState> {
  const result = await startCardCheckoutAction(offerIdOf(formData));
  return {
    message:
      result.status === "unavailable"
        ? "No pudimos abrir el pago con tarjeta. Inténtalo de nuevo en unos minutos."
        : transferRefusalMessage(result.status),
  };
}

// "Pagar por transferencia": registers a pending transfer and shows its instructions page.
export async function requestTransferFormAction(_previous: PurchaseState, formData: FormData): Promise<PurchaseState> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getUser();
  const resend = readResendEnv();
  const result = await requestTransfer(
    { repository: createSupabaseEnrollmentRepository(supabase), mailer: resend ? createResendTransferMailer(resend) : undefined },
    { userId: data.user?.id ?? null, email: data.user?.email ?? null, offerId: offerIdOf(formData) },
  );
  if (result.status === "requested") redirect(`/app/compra/transferencia/${encodeURIComponent(result.reference)}`);
  return { message: transferRefusalMessage(result.status) };
}
