import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { finishedProgram } from "@/features/workout-session/domain/finished";
import { createSupabaseWorkoutRepository, programPosition } from "@/features/workout-session/infrastructure/supabase-workout-repository";
import { accessToday } from "@/features/workout-session/domain/today";

import { type EnrollmentRow, type MyProgramFacts, summarizeEnrollments } from "../domain/my-purchases";
import type { StorefrontProgram } from "../domain/storefront";

type Row = { id: string; program_id: string; starts_on: string; ends_on: string | null; finished_on: string | null };

// The facts behind "Mis programas" for the programs she bought (membership enrollments are not purchases,
// `membership_id` is set on them): her enrollments, her position per program (`program_position`, the same
// rule Today uses) and, once a progress program is finished, the blocks she bought (`program_outline`).
// Titles, next blocks and offers come from the storefront read the screen already did.
export async function readMyProgramFacts(supabase: SupabaseClient, userId: string, programs: readonly StorefrontProgram[]): Promise<MyProgramFacts[]> {
  const today = accessToday();
  const { data, error } = await supabase.from("enrollments").select("id, program_id, starts_on, ends_on, finished_on").eq("user_id", userId).eq("status", "active").is("membership_id", null);
  if (error) throw new Error(`Could not read her enrollments: ${error.message}`, { cause: error });
  const rows: EnrollmentRow[] = ((data ?? []) as Row[]).map((row) => ({ id: row.id, programId: row.program_id, startsOn: row.starts_on, endsOn: row.ends_on, finishedOn: row.finished_on }));
  const summaries = summarizeEnrollments(rows, today);
  const workout = createSupabaseWorkoutRepository(supabase);

  const facts = await Promise.all(
    [...summaries].map(async ([programId, summary]): Promise<MyProgramFacts> => {
      const program = programs.find((candidate) => candidate.id === programId);
      const at = summary.active ? await programPosition(supabase, userId, programId) : null;
      const accessMode = program?.accessMode ?? "months";
      const closed = at !== null && summary.finishedIds.includes(at.enrollmentId);
      let finished = null;
      if (closed && accessMode === "progress") {
        const purchased = await workout.purchasedBlocks(programId);
        finished = finishedProgram(purchased.length > 0 ? purchased : [at.position.blockPosition], program?.blockCount ?? 0);
      }
      return {
        programId,
        title: program?.title ?? "Tu programa",
        accessMode,
        hasOffers: (program?.offers.length ?? 0) > 0,
        nextBlock: program?.nextBlock ?? null,
        active: summary.active,
        waitingFrom: summary.waitingFrom,
        accessUntil: summary.accessUntil,
        position: at?.position ?? null,
        finished,
      };
    }),
  );
  return facts.sort((a, b) => a.title.localeCompare(b.title, "es"));
}
