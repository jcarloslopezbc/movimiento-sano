import type { SupabaseClient } from "@supabase/supabase-js";

import type { ReviewSettingsReader, ReviewSettingsWriter } from "../application/ports";

// Reads the single technique_review_settings row through the caller's session.
export function createReviewSettingsReader(supabase: SupabaseClient): ReviewSettingsReader {
  return {
    async read() {
      const { data, error } = await supabase
        .from("technique_review_settings")
        .select("price_mxn, is_active")
        .eq("id", true)
        .maybeSingle();
      if (error) {
        console.error("Could not read the review settings", { code: error.code });
        return null;
      }
      return data ? { priceMxn: Number(data.price_mxn), isActive: data.is_active } : null;
    },
  };
}

// Updates the row through the staff's own session (RLS: staff update only). A non-staff session
// updates zero rows, which counts as a failure.
export function createReviewSettingsWriter(supabase: SupabaseClient): ReviewSettingsWriter {
  return {
    async write(settings) {
      const { data, error } = await supabase
        .from("technique_review_settings")
        .update({ price_mxn: settings.priceMxn, is_active: settings.isActive })
        .eq("id", true)
        .select("id");
      if (error) {
        console.error("Could not save the review settings", { code: error.code });
        return "failed";
      }
      return data.length === 1 ? "ok" : "failed";
    },
  };
}
