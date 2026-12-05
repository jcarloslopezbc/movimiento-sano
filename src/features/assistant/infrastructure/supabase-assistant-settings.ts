import type { SupabaseClient } from "@supabase/supabase-js";

import { type AssistantSettings, DEFAULT_ASSISTANT_MODEL } from "../application/ports";

export function createSupabaseAssistantSettings(supabase: SupabaseClient): AssistantSettings {
  return {
    async model() {
      const { data, error } = await supabase.from("agent_settings").select("model").single();
      if (error) throw new Error(error.message);
      return (data as { model: string } | null)?.model ?? DEFAULT_ASSISTANT_MODEL;
    },

    async setModel(model) {
      const trimmed = model.trim();
      if (!trimmed) throw new Error("The assistant model cannot be empty.");
      const { data, error } = await supabase.from("agent_settings").update({ model: trimmed }).eq("id", true).select("id");
      if (error) throw new Error(error.message);
      // RLS hides the row from non-staff: an update that touched nothing did not happen.
      if (!data || data.length === 0) throw new Error("The assistant model was not updated.");
    },
  };
}
