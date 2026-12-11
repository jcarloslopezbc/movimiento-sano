import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { createSupabaseWorkoutRepository } from "@/features/workout-session/infrastructure/supabase-workout-repository";
import type { Video } from "@/features/workout-session/domain/workout";

import type { CheckInRepository } from "../application/ports";

type LibraryRow = {
  links: Array<{ position: number; category: { position: number } | null }>;
  body_zones: string[];
  video: { provider: Video["provider"]; provider_id: string; library_id: string | null; title: string } | null;
};

// Student client: RLS shows only her own check-ins and accepts writes only for the week she is in.
export function createSupabaseCheckInRepository(supabase: SupabaseClient): CheckInRepository {
  const workout = createSupabaseWorkoutRepository(supabase);
  return {
    activeEnrollment: workout.activeEnrollment,
    profile: workout.profile,
    block: workout.block,
    routinesForBlock: workout.routinesForBlock,
    days: workout.days,
    completedDays: workout.completedDays,

    async existing(key) {
      const { data, error } = await supabase
        .from("check_ins")
        .select("fatigue, progressed, pain, pain_zones, notes")
        .eq("enrollment_id", key.enrollmentId)
        .eq("scope", "week")
        .eq("block_position", key.blockPosition)
        .eq("week", key.week)
        .maybeSingle();
      if (error) throw new Error(`Could not read the check-in: ${error.message}`, { cause: error });
      return data ? { fatigue: data.fatigue, progressed: data.progressed, pain: data.pain, painZones: data.pain_zones, notes: data.notes } : null;
    },

    async save(key, input) {
      const { error } = await supabase.from("check_ins").upsert(
        {
          user_id: key.userId,
          enrollment_id: key.enrollmentId,
          scope: key.scope,
          block_position: key.blockPosition,
          week: key.week,
          fatigue: input.fatigue,
          progressed: input.progressed,
          pain: input.pain,
          pain_zones: input.painZones,
          notes: input.notes,
        },
        { onConflict: "enrollment_id,scope,block_position,week" },
      );
      if (error) throw new Error(`Could not save the check-in: ${error.message}`, { cause: error });
    },

    async libraryItems() {
      const { data, error } = await supabase
        .from("library_items")
        .select("body_zones, links:library_item_categories(position, category:library_categories(position)), video:videos(provider, provider_id, library_id, title)")
        .order("created_at")
        .order("id");
      if (error) throw new Error(`Could not read the library: ${error.message}`, { cause: error });
      // The item's best place: its first category (lowest category position) and its position there.
      const place = (row: LibraryRow) =>
        row.links
          .filter((link) => link.category)
          .map((link) => [link.category!.position, link.position] as const)
          .sort((a, b) => a[0] - b[0] || a[1] - b[1])[0] ?? [Infinity, Infinity];
      return (data as unknown as LibraryRow[])
        .filter((row): row is LibraryRow & { video: NonNullable<LibraryRow["video"]> } => row.video !== null)
        .sort((a, b) => place(a)[0] - place(b)[0] || place(a)[1] - place(b)[1])
        .map((row) => ({ bodyZones: row.body_zones, video: { provider: row.video.provider, providerId: row.video.provider_id, libraryId: row.video.library_id, title: row.video.title } }));
    },
  };
}
