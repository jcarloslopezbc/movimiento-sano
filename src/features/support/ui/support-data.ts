import "server-only";

import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import type { SupportContact } from "../domain/support-contact";

// The support contact for the signed-in user (RLS: any signed-in user reads the single row). A read
// failure shows no contact rather than breaking the account screen.
export async function loadSupportContact(): Promise<SupportContact> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.from("support_settings").select("whatsapp_number, email").maybeSingle();
  if (error) {
    console.error("Could not read the support contact", { code: error.code });
    return { whatsappNumber: null, email: null };
  }
  return { whatsappNumber: data?.whatsapp_number ?? null, email: data?.email ?? null };
}
