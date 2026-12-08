import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Video } from "@/features/workout-session/domain/workout";
import { createSupabaseWorkoutRepository } from "@/features/workout-session/infrastructure/supabase-workout-repository";

import type { WelcomeRepository } from "../application/ports";

type VideoRow = { provider: Video["provider"]; provider_id: string; library_id: string | null; title: string } | null;

function fail(what: string, error: { message: string }): never {
  throw new Error(`Could not ${what}: ${error.message}`, { cause: error });
}

// Students read through RLS (active enrollment in the program); staff write (staff policies).
export function createSupabaseWelcomeRepository(supabase: SupabaseClient): WelcomeRepository {
  return {
    activeEnrollment: createSupabaseWorkoutRepository(supabase).activeEnrollment,

    async welcome(programId) {
      const [program, equipment] = await Promise.all([
        supabase
          .from("programs")
          .select("welcome_md, video:videos!programs_welcome_video_id_fkey(provider, provider_id, library_id, title)")
          .eq("id", programId)
          .maybeSingle(),
        supabase.from("program_equipment").select("id, name, url").eq("program_id", programId).order("position").order("created_at"),
      ]);
      if (program.error) fail("read the program welcome", program.error);
      if (equipment.error) fail("read the program equipment", equipment.error);
      if (!program.data) return null;
      const video = program.data.video as unknown as VideoRow;
      return {
        welcomeMd: program.data.welcome_md,
        video: video ? { provider: video.provider, providerId: video.provider_id, libraryId: video.library_id, title: video.title } : null,
        equipment: equipment.data ?? [],
      };
    },

    async setWelcomeText(programId, text) {
      const { data, error } = await supabase.from("programs").update({ welcome_md: text }).eq("id", programId).select("id");
      if (error) fail("save the welcome text", error);
      if (!data?.length) throw new Error("Could not save the welcome text: program not found");
    },

    async addEquipment(programId, item) {
      const last = await supabase.from("program_equipment").select("position").eq("program_id", programId).order("position", { ascending: false }).limit(1).maybeSingle();
      if (last.error) fail("read the equipment order", last.error);
      const { error } = await supabase.from("program_equipment").insert({ program_id: programId, name: item.name, url: item.url, position: (last.data?.position ?? 0) + 1 });
      if (error) fail("add the equipment", error);
    },

    async updateEquipment(id, item) {
      const { data, error } = await supabase.from("program_equipment").update({ name: item.name, url: item.url }).eq("id", id).select("id");
      if (error) fail("save the equipment", error);
      if (!data?.length) throw new Error("Could not save the equipment: not found");
    },

    async deleteEquipment(id) {
      const { error } = await supabase.from("program_equipment").delete().eq("id", id);
      if (error) fail("delete the equipment", error);
    },
  };
}
