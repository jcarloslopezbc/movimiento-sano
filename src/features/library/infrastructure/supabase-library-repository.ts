import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { LibraryRepository } from "../application/ports";
import type { LibraryCategory, LibraryVideo, TrainingLevel } from "../domain/library";

// Student client only: RLS returns the items and videos to students with an active enrollment.

function fail(what: string, error: { message: string }): never {
  throw new Error(`Could not read ${what}: ${error.message}`, { cause: error });
}

type ItemRow = {
  id: string;
  category: LibraryCategory;
  level: TrainingLevel | null;
  body_zones: string[];
  conditions: string[];
  when_to_use_md: string | null;
  position: number;
  video: { provider: LibraryVideo["provider"]; provider_id: string; library_id: string | null; title: string; duration_seconds: number | null; thumbnail_file_name: string | null } | null;
};

export function createSupabaseLibraryRepository(supabase: SupabaseClient): LibraryRepository {
  return {
    async hasActiveEnrollment(userId, today) {
      const { data, error } = await supabase
        .from("enrollments")
        .select("id")
        .eq("user_id", userId)
        .eq("status", "active")
        .lte("starts_on", today)
        .or(`ends_on.is.null,ends_on.gte.${today}`)
        .limit(1)
        .maybeSingle();
      if (error) fail("the enrollment", error);
      return data !== null;
    },

    async items() {
      const { data, error } = await supabase
        .from("library_items")
        .select("id, category, level, body_zones, conditions, when_to_use_md, position, video:videos(provider, provider_id, library_id, title, duration_seconds, thumbnail_file_name)")
        ;
      if (error) fail("the library", error);
      return (data as unknown as ItemRow[]).flatMap((row) =>
        row.video
          ? [
              {
                id: row.id,
                category: row.category,
                level: row.level,
                bodyZones: row.body_zones,
                conditions: row.conditions,
                whenToUseMd: row.when_to_use_md,
                position: row.position,
                video: {
                  provider: row.video.provider,
                  providerId: row.video.provider_id,
                  libraryId: row.video.library_id,
                  title: row.video.title,
                  durationSeconds: row.video.duration_seconds,
                  thumbnailFileName: row.video.thumbnail_file_name,
                },
              },
            ]
          : [],
      );
    },
  };
}
