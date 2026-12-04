import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { DAY_EXERCISE_COLUMNS, type DayExerciseRow, toDayExercises } from "@/features/program/infrastructure/supabase-content-repository";

import type { WorkoutRepository } from "../application/ports";
import type { Video } from "../domain/workout";

// Student client: RLS returns only what she has unlocked (blocks, routines, days, exercises,
// videos), so an empty answer means "not yours yet", never someone else's data.

type VideoRow = { provider: Video["provider"]; provider_id: string; library_id: string | null; title: string } | null;

const VIDEO_COLUMNS = "provider, provider_id, library_id, title";

function toVideo(row: VideoRow): Video | null {
  return row ? { provider: row.provider, providerId: row.provider_id, libraryId: row.library_id, title: row.title } : null;
}

function fail(what: string, error: { message: string }): never {
  throw new Error(`Could not read ${what}: ${error.message}`, { cause: error });
}

export function createSupabaseWorkoutRepository(supabase: SupabaseClient): WorkoutRepository {
  return {
    async activeEnrollment(userId, today) {
      const { data, error } = await supabase
        .from("enrollments")
        .select("program_id, starts_on, unlock_offset, block_from, block_to, program:programs(title)")
        .eq("user_id", userId)
        .eq("status", "active")
        .lte("starts_on", today)
        .or(`ends_on.is.null,ends_on.gte.${today}`)
        .order("starts_on", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) fail("the enrollment", error);
      const program = data?.program as { title: string } | null | undefined;
      if (!data || !program) return null;
      return {
        programId: data.program_id,
        programTitle: program.title,
        startsOn: data.starts_on,
        unlockOffset: data.unlock_offset,
        blockFrom: data.block_from,
        blockTo: data.block_to,
      };
    },

    async profile(userId) {
      const { data, error } = await supabase.from("onboarding_answers").select("environment, level").eq("user_id", userId).maybeSingle();
      if (error) fail("the onboarding answers", error);
      return data ? { environment: data.environment, level: data.level } : null;
    },

    async block(programId, position) {
      const { data, error } = await supabase.from("blocks").select("id, title").eq("program_id", programId).eq("position", position).maybeSingle();
      if (error) fail("the block", error);
      return data;
    },

    async routineForBlock(blockId, profile) {
      const { data, error } = await supabase
        .from("block_templates")
        .select("week_offset, template:workout_templates!inner(id, title, environment, level)")
        .eq("block_id", blockId)
        .eq("template.environment", profile.environment)
        .eq("template.level", profile.level)
        .limit(1)
        .maybeSingle();
      if (error) fail("the routine", error);
      const template = data?.template as { id: string; title: string } | null | undefined;
      return data && template ? { templateId: template.id, title: template.title, weekOffset: data.week_offset } : null;
    },

    async days(templateId, week) {
      const { data, error } = await supabase
        .from("workout_days")
        .select(`id, day_index, title, video:videos(${VIDEO_COLUMNS})`)
        .eq("workout_template_id", templateId)
        .lte("week_from", week)
        .gte("week_to", week)
        .order("day_index");
      if (error) fail("the days", error);
      return (data ?? []).map((row) => ({ id: row.id, dayIndex: row.day_index, title: row.title, video: toVideo(row.video as unknown as VideoRow) }));
    },

    async exercises(dayId) {
      const { data, error } = await supabase.from("day_exercises").select(DAY_EXERCISE_COLUMNS).eq("workout_day_id", dayId);
      if (error) fail("the exercises", error);
      const exercises = toDayExercises((data ?? []) as unknown as DayExerciseRow[]);
      const ids = [...new Set(exercises.map((exercise) => exercise.exerciseId))];
      if (ids.length === 0) return [];
      const demos = await supabase.from("exercises").select(`id, demo:videos(${VIDEO_COLUMNS})`).in("id", ids);
      if (demos.error) fail("the exercise demos", demos.error);
      const demoById = new Map((demos.data ?? []).map((row) => [row.id, toVideo(row.demo as unknown as VideoRow)]));
      return exercises.map((exercise) => ({ ...exercise, demoVideo: demoById.get(exercise.exerciseId) ?? null }));
    },
  };
}
