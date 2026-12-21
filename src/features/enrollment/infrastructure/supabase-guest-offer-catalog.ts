import type { SupabaseClient } from "@supabase/supabase-js";

import type { GuestOfferCatalog } from "../application/guest-checkout";

// The launch program the landing sells (odd/tasks/app-launch-sale.md L3, L4).
export const LAUNCH_PROGRAM_SLUG = "sistema-fuerza-progresiva";

// `offer_price` is the price in force (the promo one while it applies), like every other checkout.
type OfferRow = { id: string; program_id: string; title: string; offer_price: number | string; access_months: number; is_active: boolean };

// Reads with the service role client: `offer_price` is revoked for visitors (L3) and a guest
// checkout runs before any session exists. The price comes only from the database, never from
// the request.
export function createSupabaseGuestOfferCatalog(supabase: SupabaseClient): GuestOfferCatalog {
  return {
    async findLaunchOffer(plan) {
      let query = supabase
        .from("program_offers")
        .select("id, program_id, title, offer_price, access_months, is_active, programs!inner(slug, is_published)")
        .eq("programs.slug", LAUNCH_PROGRAM_SLUG)
        .eq("programs.is_published", true)
        .eq("is_active", true);
      // One block = the offer of one period; the whole program = the offer without periods.
      query = plan === "block" ? query.eq("periods", 1) : query.is("periods", null);
      const { data, error } = await query.maybeSingle();
      if (error) throw new Error(`Could not read the launch offer: ${error.message}`, { cause: error });
      if (!data) return null;
      const row = data as OfferRow;
      return {
        id: row.id,
        programId: row.program_id,
        title: row.title,
        // numeric columns may arrive as strings depending on the PostgREST settings.
        priceMxn: Number(row.offer_price),
        accessMonths: row.access_months,
        isActive: row.is_active,
      };
    },
  };
}
