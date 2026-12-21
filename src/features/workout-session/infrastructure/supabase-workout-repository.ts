import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { DAY_EXERCISE_COLUMNS, type DayExerciseRow, toDayExercises } from "@/features/program/infrastructure/supabase-content-repository";
import { pickRoutinePerEnvironment } from "@/features/program/domain/routine";

import { RefusedWriteError, type WorkoutRepository } from "../application/ports";
import type { Position } from "../domain/today";
import type { Environment, ExerciseSession, LoggedSet, RoutineVersion, SetValues, Video } from "../domain/workout";
import { writeError } from "./write-error";

// Student client: RLS returns only what she has unlocked (blocks, routines, days, exercises,
// videos), so an empty answer means "not yours yet", never someone else's data.

type VideoRow = { provider: Video["provider"]; provider_id: string; library_id: string | null; title: string } | null;

const VIDEO_COLUMNS = "provider, provider_id, library_id, title";

function toVideo(row: VideoRow): Video | null {
  return row ? { provider: row.provider, providerId: row.provider_id, libraryId: row.library_id, title: row.title } : null;
}

type SetRow = { weight_kg: number | null; reps: number | null; duration_s: number | null; rpe: number | null };

function toSetValues(row: SetRow): SetValues {
  return { weightKg: row.weight_kg, reps: row.reps, durationS: row.duration_s, rpe: row.rpe };
}

function fail(what: string, error: { message: string }): never {
  throw new Error(`Could not read ${what}: ${error.message}`, { cause: error });
}

// Blocks of the program. A student only reads the blocks she has unlocked (RLS), so the count comes
// from the `program_block_count` function, never from counting `blocks` rows.
async function blockCountOf(supabase: SupabaseClient, programId: string): Promise<number> {
  const { data, error } = await supabase.rpc("program_block_count", { program: programId });
  if (error) fail("the program block count", error);
  return Number(data ?? 0);
}

// Where she is in a program and the enrollment holding that block (odd/tasks/e21-week-by-completion.md
// S2): the database's `program_position`, the same rule its content gates use.
export async function programPosition(
  supabase: SupabaseClient,
  userId: string,
  programId: string,
): Promise<{ position: Position; enrollmentId: string } | null> {
  const { data, error } = await supabase.rpc("program_position", { target: userId, program: programId });
  if (error) fail("the program position", error);
  const row = ((data ?? []) as { block_position: number; week: number; enrollment_id: string }[])[0];
  return row ? { position: { blockPosition: row.block_position, weekInBlock: row.week }, enrollmentId: row.enrollment_id } : null;
}

// The enrollments of hers in the program that are finished (`finished_on`, set by the database in the
// "next week" step): the one holding her position tells whether logging is closed.
async function finishedEnrollmentIds(supabase: SupabaseClient, userId: string, programId: string): Promise<string[]> {
  const { data, error } = await supabase.from("enrollments").select("id, finished_on").eq("user_id", userId).eq("program_id", programId);
  if (error) fail("her finished enrollments", error);
  return (data ?? []).filter((row) => row.finished_on != null).map((row) => row.id as string);
}

export function createSupabaseWorkoutRepository(supabase: SupabaseClient): WorkoutRepository {
  return {
    async activeEnrollment(userId, today) {
      const { data, error } = await supabase
        .from("enrollments")
        .select("id, program_id, starts_on, program:programs(title, weeks_per_block, access_mode)")
        .eq("user_id", userId)
        .eq("status", "active")
        .lte("starts_on", today)
        .or(`ends_on.is.null,ends_on.gte.${today}`)
        // The program she chose to continue, else the latest started.
        .order("selected_at", { ascending: false, nullsFirst: false })
        .order("starts_on", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) fail("the enrollment", error);
      const program = data?.program as { title: string; weeks_per_block: number; access_mode: "months" | "progress" } | null | undefined;
      if (!data || !program) return null;
      const [blockCount, at, finishedIds] = await Promise.all([
        blockCountOf(supabase, data.program_id),
        programPosition(supabase, userId, data.program_id),
        finishedEnrollmentIds(supabase, userId, data.program_id),
      ]);
      return {
        id: at?.enrollmentId ?? data.id,
        programId: data.program_id,
        programTitle: program.title,
        startsOn: data.starts_on,
        blockCount,
        weeksPerBlock: program.weeks_per_block,
        position: at?.position ?? null,
        // The enrollment holding her position is closed (odd/tasks/e27-strength-launch.md S7).
        finished: finishedIds.includes(at?.enrollmentId ?? data.id),
        byProgress: program.access_mode === "progress",
      };
    },

    async upcomingEnrollment(userId, today) {
      // RLS keeps the program closed until the start date, so the title comes from the definer storefront
      // function; her own enrollment row is readable.
      const { data, error } = await supabase
        .from("enrollments")
        .select("program_id, starts_on")
        .eq("user_id", userId)
        .eq("status", "active")
        .gt("starts_on", today)
        .order("starts_on", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (error) fail("her upcoming enrollment", error);
      if (!data) return null;
      const programs = await supabase.rpc("storefront_programs");
      if (programs.error) fail("the programs on sale", programs.error);
      const program = ((programs.data ?? []) as { id: string; title: string }[]).find((row) => row.id === data.program_id);
      return { programTitle: program?.title ?? "Tu programa", startsOn: data.starts_on };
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

    async blockProgression(blockId) {
      const { data, error } = await supabase
        .from("blocks")
        .select("rpe_min, rpe_max, rir_target, progression_rule, fatigue_gate")
        .eq("id", blockId)
        .maybeSingle();
      if (error) fail("the block's progression rule", error);
      if (!data) return null;
      return { rpeMin: data.rpe_min, rpeMax: data.rpe_max, rirTarget: data.rir_target, progressionRule: data.progression_rule, fatigueGate: data.fatigue_gate };
    },

    async routinesForBlock(blockId, level) {
      const { data, error } = await supabase
        .from("block_templates")
        .select("week_offset, template:workout_templates!inner(id, title, environment, level)")
        .eq("block_id", blockId)
        .or(`level.eq.${level},level.is.null`, { referencedTable: "template" })
        .order("week_offset");
      if (error) fail("the routines", error);
      const versions = (data ?? []).flatMap((row) => {
        const template = row.template as unknown as { id: string; title: string; environment: RoutineVersion["environment"]; level: string | null } | null;
        return template ? [{ environment: template.environment, level: template.level, templateId: template.id, title: template.title, weekOffset: row.week_offset }] : [];
      });
      // One routine per environment: hers, else the one for every level.
      return pickRoutinePerEnvironment(versions).map(({ environment, templateId, title, weekOffset }) => ({ environment, templateId, title, weekOffset }));
    },

    async weekPublished(programId, blockPosition, week) {
      const { data, error } = await supabase.rpc("program_week_published", { program: programId, block_position: blockPosition, week });
      if (error) fail("whether the week is published", error);
      return data !== false;
    },

    async unpublishedVersions(blockId, level) {
      const { data, error } = await supabase.rpc("block_unpublished_versions", { block: blockId });
      if (error) fail("the unpublished versions", error);
      const rows = (data ?? []) as { environment: Environment; level: string | null }[];
      return [...new Set(rows.filter((row) => row.level === null || row.level === level).map((row) => row.environment))];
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
    async completedDays(enrollmentId, blockPosition, week) {
      const { data, error } = await supabase
        .from("workout_sessions")
        .select("day_index")
        .eq("enrollment_id", enrollmentId)
        .eq("block_position", blockPosition)
        .eq("week", week)
        .not("completed_at", "is", null);
      if (error) fail("the completed days", error);
      return [...new Set((data ?? []).map((row) => row.day_index as number))];
    },

    async openSession(key) {
      const { data, error } = await supabase
        .from("workout_sessions")
        .select("id, client_id")
        .eq("enrollment_id", key.enrollmentId)
        .eq("workout_day_id", key.dayId)
        .eq("block_position", key.blockPosition)
        .eq("week", key.week)
        .is("completed_at", null)
        .maybeSingle();
      if (error) fail("the open session", error);
      return data ? { id: data.id, clientId: data.client_id } : null;
    },

    async createSession(key) {
      // Upsert on the client id: the same id returns her own session; an id of someone else's is
      // refused by RLS. The day index comes from the routine day (trigger).
      const { data, error } = await supabase
        .from("workout_sessions")
        .upsert(
          {
            user_id: key.userId,
            enrollment_id: key.enrollmentId,
            workout_day_id: key.dayId,
            block_position: key.blockPosition,
            week: key.week,
            client_id: key.clientId,
          },
          { onConflict: "client_id" },
        )
        .select("id, client_id")
        .single();
      if (error) throw writeError("the session", error);
      return { id: data.id, clientId: data.client_id };
    },

    async loggedSets(sessionId) {
      const { data, error } = await supabase
        .from("set_logs")
        .select("client_id, day_exercise_id, set_index, weight_kg, reps, duration_s, rpe")
        .eq("session_id", sessionId)
        .order("set_index");
      if (error) fail("the logged sets", error);
      return (data ?? []).map(
        (row): LoggedSet => ({
          clientId: row.client_id,
          dayExerciseId: row.day_exercise_id,
          setIndex: row.set_index,
          ...toSetValues(row),
        }),
      );
    },

    async latestSetValues(exerciseIds, excludeSessionId) {
      if (exerciseIds.length === 0) return {};
      let query = supabase
        .from("set_logs")
        .select("weight_kg, reps, duration_s, rpe, day_exercise:day_exercises!inner(exercise_id)")
        .in("day_exercise.exercise_id", exerciseIds)
        .order("logged_at", { ascending: false })
        .limit(200);
      if (excludeSessionId) query = query.neq("session_id", excludeSessionId);
      const { data, error } = await query;
      if (error) fail("her latest sets", error);
      const latest: Record<string, SetValues> = {};
      for (const row of data ?? []) {
        const exerciseId = (row.day_exercise as unknown as { exercise_id: string }).exercise_id;
        latest[exerciseId] ??= toSetValues(row);
      }
      return latest;
    },

    async recentSessions(exerciseIds) {
      if (exerciseIds.length === 0) return {};
      // One query for every exercise of the day; the newest sets first bound the rows read.
      const { data, error } = await supabase
        .from("set_logs")
        .select("session_id, set_index, weight_kg, reps, duration_s, rpe, session:workout_sessions!inner(completed_at), day_exercise:day_exercises!inner(exercise_id)")
        .in("day_exercise.exercise_id", exerciseIds)
        .not("session.completed_at", "is", null)
        .order("logged_at", { ascending: false })
        .limit(600);
      if (error) fail("her recent sessions", error);
      type Row = SetRow & { session_id: string; set_index: number; session: { completed_at: string }; day_exercise: { exercise_id: string } };
      const sessions = new Map<string, { completedAt: string; sessionId: string; sets: { setIndex: number; values: SetValues }[] }[]>();
      for (const row of (data ?? []) as unknown as Row[]) {
        const exerciseId = row.day_exercise.exercise_id;
        const list = sessions.get(exerciseId) ?? [];
        let entry = list.find((candidate) => candidate.sessionId === row.session_id);
        if (!entry) {
          entry = { completedAt: row.session.completed_at, sessionId: row.session_id, sets: [] };
          list.push(entry);
        }
        entry.sets.push({ setIndex: row.set_index, values: toSetValues(row) });
        sessions.set(exerciseId, list);
      }
      const recent: Record<string, ExerciseSession[]> = {};
      for (const [exerciseId, list] of sessions) {
        recent[exerciseId] = list
          .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
          .slice(0, 2)
          .map((entry) => ({ sets: entry.sets.sort((a, b) => a.setIndex - b.setIndex).map((set) => set.values) }));
      }
      return recent;
    },

    async latestWeeklyFatigue(enrollmentId) {
      const { data, error } = await supabase
        .from("check_ins")
        .select("fatigue")
        .eq("enrollment_id", enrollmentId)
        .eq("scope", "week")
        .order("block_position", { ascending: false })
        .order("week", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) fail("her latest check-in", error);
      return data ? data.fatigue : null;
    },

    async saveSet(set) {
      const { error } = await supabase.from("set_logs").upsert(
        {
          session_id: set.sessionId,
          day_exercise_id: set.dayExerciseId,
          set_index: set.setIndex,
          weight_kg: set.values.weightKg,
          reps: set.values.reps,
          duration_s: set.values.durationS,
          rpe: set.values.rpe,
          client_id: set.clientId,
        },
        { onConflict: "client_id" },
      );
      if (error) throw writeError("the set", error);
    },

    async completeSession(sessionId) {
      const { error } = await supabase.from("workout_sessions").update({ completed_at: new Date().toISOString() }).eq("id", sessionId).is("completed_at", null);
      if (error) throw writeError("the session", error);
    },

    async sessionDiary(key) {
      const { data, error } = await supabase
        .from("workout_sessions")
        .select("id, feeling, to_improve, session_rpe")
        .eq("enrollment_id", key.enrollmentId)
        .eq("day_index", key.dayIndex)
        .eq("block_position", key.blockPosition)
        .eq("week", key.week)
        .not("completed_at", "is", null)
        .order("completed_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) fail("the session diary", error);
      return data ? { sessionId: data.id, feeling: data.feeling, toImprove: data.to_improve, rpe: data.session_rpe === null ? null : Number(data.session_rpe) } : null;
    },

    async saveDiary(sessionId, diary) {
      const { data, error } = await supabase
        .from("workout_sessions")
        .update({ feeling: diary.feeling, to_improve: diary.toImprove, session_rpe: diary.rpe })
        .eq("id", sessionId)
        .select("id");
      if (error) throw writeError("the diary", error);
      // RLS hides other students' sessions: nothing updated means it is not hers.
      if (!data || data.length === 0) throw new RefusedWriteError("the diary");
    },

    async purchasedBlocks(programId) {
      const { data, error } = await supabase.rpc("program_outline", { program: programId });
      if (error) fail("the program outline", error);
      return ((data ?? []) as { block_position: number; purchased: boolean }[]).filter((row) => row.purchased).map((row) => row.block_position);
    },

    async advanceWeek({ programId, from, missingDays, reason }) {
      const { data, error } = await supabase.rpc("advance_week", {
        program: programId,
        from_block: from.blockPosition,
        from_week: from.weekInBlock,
        missing_days: missingDays,
        reason,
      });
      // The week she would enter is not published: she stays where she is (S6), the screen says so.
      if (error?.message.startsWith("week_not_open:")) return { position: from, moved: false };
      if (error) throw new Error(`Could not advance the week: ${error.message}`, { cause: error });
      const row = ((data ?? []) as { block_position: number; week: number; moved: boolean }[])[0];
      if (!row) throw new Error("Could not advance the week: no answer");
      return { position: { blockPosition: row.block_position, weekInBlock: row.week }, moved: row.moved };
    },
  };
}
