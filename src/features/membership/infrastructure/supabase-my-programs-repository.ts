import type { SupabaseClient } from "@supabase/supabase-js";

import type { ChooseResult, MyProgramsRepository } from "../application/choose-program";

// The student client: `my_membership_programs`, `start_membership_program` and `select_program` act
// for the caller only (security definer, keyed on her session).

type ProgramRow = {
  program_id: string;
  program_title: string;
  plan_title: string;
  membership_ends_on: string;
  enrollment_id: string | null;
  enrollment_starts_on: string | null;
};

// `no_data_found`: no current membership includes the program, or the enrollment is not hers to continue.
const REFUSED = "P0002";

function fail(what: string, error: { message: string }): never {
  throw new Error(`Could not ${what}: ${error.message}`, { cause: error });
}

export function createSupabaseMyProgramsRepository(supabase: SupabaseClient): MyProgramsRepository {
  return {
    async list() {
      const { data, error } = await supabase.rpc("my_membership_programs");
      if (error) fail("read her membership programs", error);
      return ((data ?? []) as ProgramRow[]).map((row) => ({
        programId: row.program_id,
        title: row.program_title,
        planTitle: row.plan_title,
        membershipEndsOn: row.membership_ends_on,
        enrollmentId: row.enrollment_id,
        enrollmentStartsOn: row.enrollment_starts_on,
      }));
    },

    async start(programId): Promise<ChooseResult> {
      const { error } = await supabase.rpc("start_membership_program", { program: programId });
      if (error?.code === REFUSED) return "refused";
      if (error) fail("start the program", error);
      return "chosen";
    },

    async select(enrollmentId): Promise<ChooseResult> {
      const { error } = await supabase.rpc("select_program", { enrollment: enrollmentId });
      if (error?.code === REFUSED) return "refused";
      if (error) fail("continue the program", error);
      return "chosen";
    },
  };
}
