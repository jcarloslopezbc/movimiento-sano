import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { pickRoutinePerEnvironment } from "@/features/program/domain/routine";
import type { BlockRoutine, ProgressRepository } from "../application/ports";
import type { RoutineDay } from "../domain/adherence";
import type { WeightedSet } from "../domain/records";

// Student client only: RLS returns her own sessions and sets, and the routines of the blocks she
// has unlocked (the others come back empty, which is fine: only past and current blocks need them).

const PAGE_SIZE = 1000;

function fail(what: string, error: { message: string }): never {
  throw new Error(`Could not read ${what}: ${error.message}`, { cause: error });
}

type SetRow = {
  weight_kg: number | null;
  reps: number | null;
  session: { block_position: number; started_at: string };
  day_exercise: { exercise: { id: string; name: string } };
};

// Blocks of the program. A student only reads the blocks she has unlocked (RLS), so the count comes
// from the `program_block_count` function, never from counting `blocks` rows.
async function blockCountOf(supabase: SupabaseClient, programId: string): Promise<number> {
  const { data, error } = await supabase.rpc("program_block_count", { program: programId });
  if (error) fail("the program block count", error);
  return Number(data ?? 0);
}

export function createSupabaseProgressRepository(supabase: SupabaseClient): ProgressRepository {
  return {
    // Same rule as the Today screen: the chosen, else the latest started among her active enrollments.
    async activeEnrollment(userId, today) {
      const { data, error } = await supabase
        .from("enrollments")
        .select("id, program_id, starts_on, unlock_offset, block_from, block_to, program:programs(title)")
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
      const program = data?.program as { title: string } | null | undefined;
      if (!data || !program) return null;
      const blockCount = await blockCountOf(supabase, data.program_id);
      return {
        id: data.id,
        programId: data.program_id,
        programTitle: program.title,
        startsOn: data.starts_on,
        unlockOffset: data.unlock_offset,
        blockFrom: data.block_from,
        blockTo: data.block_to,
        blockCount,
      };
    },

    async profile(userId) {
      const { data, error } = await supabase.from("onboarding_answers").select("environment, level").eq("user_id", userId).maybeSingle();
      if (error) fail("the onboarding answers", error);
      return data ? { environment: data.environment, level: data.level } : null;
    },

    // The outline lists every block title, bought or not (the blocks table only shows unlocked ones).
    async blocks(programId) {
      const { data, error } = await supabase.rpc("program_outline", { program: programId });
      if (error) fail("the program outline", error);
      return ((data ?? []) as { block_position: number; block_title: string }[]).map((row) => ({ position: row.block_position, title: row.block_title }));
    },

    async routines(programId, level) {
      const { data, error } = await supabase
        .from("blocks")
        .select("position, block_templates!inner(week_offset, template:workout_templates!inner(id, environment, level))")
        .eq("program_id", programId)
        .or(`level.eq.${level},level.is.null`, { referencedTable: "block_templates.template" });
      if (error) fail("the routines", error);
      const rows = (data ?? []) as unknown as {
        position: number;
        block_templates: { week_offset: number; template: { id: string; environment: string; level: string | null } }[];
      }[];
      // One routine per environment of the block (video and machines, odd/tasks/e14-wix-parity.md S1):
      // hers, else the one for every level.
      const picked = rows.flatMap((row) =>
        pickRoutinePerEnvironment(row.block_templates.map((link) => ({ ...link, environment: link.template.environment, level: link.template.level }))).map((link) => ({
          blockPosition: row.position,
          weekOffset: link.week_offset,
          templateId: link.template.id,
        })),
      );
      if (picked.length === 0) return [];
      const ids = [...new Set(picked.map((routine) => routine.templateId))];
      const days = await supabase.from("workout_days").select("workout_template_id, day_index, week_from, week_to").in("workout_template_id", ids);
      if (days.error) fail("the routine days", days.error);
      const daysOf = new Map<string, RoutineDay[]>();
      for (const row of days.data ?? []) {
        const list = daysOf.get(row.workout_template_id) ?? [];
        list.push({ weekFrom: row.week_from, weekTo: row.week_to, dayIndex: row.day_index });
        daysOf.set(row.workout_template_id, list);
      }
      return picked.map((routine): BlockRoutine => ({ blockPosition: routine.blockPosition, weekOffset: routine.weekOffset, days: daysOf.get(routine.templateId) ?? [] }));
    },

    async completedSessions(enrollmentId) {
      const { data, error } = await supabase
        .from("workout_sessions")
        .select("block_position, week, day_index")
        .eq("enrollment_id", enrollmentId)
        .not("completed_at", "is", null);
      if (error) fail("the completed sessions", error);
      return (data ?? []).map((row) => ({ blockPosition: row.block_position as number, week: row.week as number, dayIndex: row.day_index as number }));
    },

    async weightedSets(enrollmentId) {
      const sets: WeightedSet[] = [];
      for (let from = 0; ; from += PAGE_SIZE) {
        const { data, error } = await supabase
          .from("set_logs")
          .select("weight_kg, reps, session:workout_sessions!inner(block_position, started_at), day_exercise:day_exercises!inner(exercise:exercises!day_exercises_exercise_id_fkey!inner(id, name))")
          .eq("session.enrollment_id", enrollmentId)
          .not("weight_kg", "is", null)
          .order("id")
          .range(from, from + PAGE_SIZE - 1);
        if (error) fail("the logged sets", error);
        const rows = (data ?? []) as unknown as SetRow[];
        for (const row of rows) {
          sets.push({
            exerciseId: row.day_exercise.exercise.id,
            exerciseName: row.day_exercise.exercise.name,
            weightKg: row.weight_kg,
            reps: row.reps,
            startedAt: row.session.started_at,
            blockPosition: row.session.block_position,
          });
        }
        if (rows.length < PAGE_SIZE) return sets;
      }
    },
  };
}
