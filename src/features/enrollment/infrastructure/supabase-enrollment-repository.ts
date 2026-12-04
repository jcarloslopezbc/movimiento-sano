import type { SupabaseClient } from "@supabase/supabase-js";

import type { CheckoutOffer } from "../domain/checkout";
import { CheckoutRejectedError, type EnrollmentRepository } from "../application/ports";

type OfferRow = { id: string; program_id: string; title: string; price_mxn: number | string; access_months: number; is_active: boolean };

// Pass the request's server client for a student's checkout (RLS: she sees only active offers of
// published programs and `next_purchasable_block` answers about her), or the service client in the
// webhook (it sees every offer and may call `record_checkout`, which only the service role can).
export function createSupabaseEnrollmentRepository(supabase: SupabaseClient): EnrollmentRepository {
  return {
    async getOffer(offerId): Promise<CheckoutOffer | null> {
      const { data, error } = await supabase
        .from("program_offers")
        .select("id, program_id, title, price_mxn, access_months, is_active")
        .eq("id", offerId)
        .maybeSingle();
      if (error) throw new Error(`Could not read the offer: ${error.message}`, { cause: error });
      if (!data) return null;
      const row = data as OfferRow;
      return {
        id: row.id,
        programId: row.program_id,
        title: row.title,
        // numeric columns may arrive as strings depending on the PostgREST settings.
        priceMxn: Number(row.price_mxn),
        accessMonths: row.access_months,
        isActive: row.is_active,
      };
    },

    async nextPurchasableBlock(programId) {
      const { data, error } = await supabase.rpc("next_purchasable_block", { program: programId });
      if (error) throw new Error(`Could not read the next purchasable block: ${error.message}`, { cause: error });
      return (data as number | null) ?? null;
    },

    async recordCheckout({ sessionId, userId, offerId, amountMxn, paid }) {
      const { error } = await supabase.rpc("record_checkout", { session: sessionId, buyer: userId, offer: offerId, amount: amountMxn, paid });
      if (error && isPermanent(error.code)) throw new CheckoutRejectedError(`${error.code} ${error.message}`, { cause: error });
      if (error) throw new Error(`Could not record the checkout: ${error.message}`, { cause: error });
    },
  };
}

// Data errors (class 22), constraint violations (class 23) and an unknown offer (P0002) fail the
// same way on every retry.
function isPermanent(code: string | undefined): boolean {
  return code !== undefined && (code.startsWith("22") || code.startsWith("23") || code === "P0002");
}
