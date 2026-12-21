import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { createSupabaseWorkoutRepository } from "@/features/workout-session/infrastructure/supabase-workout-repository";

import type { LibraryRepository } from "../application/ports";
import type { LibraryEntry, LibraryVideo, TrainingLevel } from "../domain/library";

// Student client only: RLS returns the items and videos to students with an active enrollment.

function fail(what: string, error: { message: string }): never {
  throw new Error(`Could not read ${what}: ${error.message}`, { cause: error });
}

type VideoRow = { provider: LibraryVideo["provider"]; provider_id: string; library_id: string | null; title: string; duration_seconds: number | null; thumbnail_file_name: string | null };
type Link = { category_id: string; position: number };
type ItemRow = {
  id: string;
  level: TrainingLevel | null;
  body_zones: string[];
  conditions: string[];
  when_to_use_md: string | null;
  video: VideoRow | null;
  categories: Link[];
};
type ExerciseLinkRow = {
  exercise_id: string;
  category_id: string;
  position: number;
  exercise: { id: string; name: string; cues_md: string | null; muscle_groups: string[]; equipment: string[]; demo: VideoRow | null } | null;
};

const VIDEO_COLUMNS = "provider, provider_id, library_id, title, duration_seconds, thumbnail_file_name";

const toVideo = (row: VideoRow): LibraryVideo => ({
  provider: row.provider,
  providerId: row.provider_id,
  libraryId: row.library_id,
  title: row.title,
  durationSeconds: row.duration_seconds,
  thumbnailFileName: row.thumbnail_file_name,
});

const placement = (links: Link[]) => ({
  categoryIds: links.map((link) => link.category_id),
  positions: Object.fromEntries(links.map((link) => [link.category_id, link.position])),
});

export function createSupabaseLibraryRepository(supabase: SupabaseClient): LibraryRepository {
  return {
    // The same read as Today's (odd/tasks/e27-strength-launch.md S4).
    upcomingEnrollment: createSupabaseWorkoutRepository(supabase).upcomingEnrollment,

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

    async categories() {
      const { data, error } = await supabase.from("library_categories").select("id, name, position").order("position");
      if (error) fail("the library categories", error);
      return data as { id: string; name: string; position: number }[];
    },

    async items() {
      const [itemsResult, exercisesResult] = await Promise.all([
        supabase
          .from("library_items")
          .select(`id, level, body_zones, conditions, when_to_use_md, video:videos(${VIDEO_COLUMNS}), categories:library_item_categories(category_id, position)`),
        supabase
          .from("exercise_library_categories")
          .select(`exercise_id, category_id, position, exercise:exercises(id, name, cues_md, muscle_groups, equipment, demo:videos(${VIDEO_COLUMNS}))`),
      ]);
      if (itemsResult.error) fail("the library", itemsResult.error);
      if (exercisesResult.error) fail("the library exercises", exercisesResult.error);

      const videoItems = (itemsResult.data as unknown as ItemRow[]).flatMap((row): LibraryEntry[] =>
        row.video
          ? [
              {
                kind: "video",
                id: row.id,
                level: row.level,
                bodyZones: row.body_zones,
                conditions: row.conditions,
                whenToUseMd: row.when_to_use_md,
                video: toVideo(row.video),
                ...placement(row.categories),
              },
            ]
          : [],
      );

      // An exercise shows only while it has a demo video; its links to categories are grouped per exercise.
      const links = new Map<string, { exercise: NonNullable<ExerciseLinkRow["exercise"]>; links: Link[] }>();
      for (const row of exercisesResult.data as unknown as ExerciseLinkRow[]) {
        if (!row.exercise?.demo) continue;
        const entry = links.get(row.exercise_id) ?? { exercise: row.exercise, links: [] };
        entry.links.push({ category_id: row.category_id, position: row.position });
        links.set(row.exercise_id, entry);
      }
      const exercises = [...links.values()].map(({ exercise, links: exerciseLinks }): LibraryEntry => ({
        kind: "exercise",
        id: exercise.id,
        name: exercise.name,
        cuesMd: exercise.cues_md,
        muscleGroups: exercise.muscle_groups,
        equipment: exercise.equipment,
        video: toVideo(exercise.demo!),
        ...placement(exerciseLinks),
      }));
      return [...videoItems, ...exercises];
    },
  };
}
