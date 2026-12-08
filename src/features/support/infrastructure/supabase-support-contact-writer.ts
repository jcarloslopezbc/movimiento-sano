import type { SupabaseClient } from "@supabase/supabase-js";

import type { SupportContactWriter } from "../application/ports";

// Updates the single support_settings row through the staff's own session (RLS: staff update only).
// A non-staff session updates zero rows, which counts as a failure.
export function createSupportContactWriter(supabase: SupabaseClient): SupportContactWriter {
  return {
    async write(contact) {
      const { data, error } = await supabase
        .from("support_settings")
        .update({ whatsapp_number: contact.whatsappNumber, email: contact.email })
        .eq("id", true)
        .select("id");
      if (error) {
        console.error("Could not save the support contact", { code: error.code });
        return "failed";
      }
      return data.length === 1 ? "ok" : "failed";
    },
  };
}
