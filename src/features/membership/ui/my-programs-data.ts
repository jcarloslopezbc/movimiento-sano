import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import type { MembershipProgram } from "../domain/my-programs";
import { createSupabaseMyProgramsRepository } from "../infrastructure/supabase-my-programs-repository";

// The programs her current memberships include, for "Mis programas" and Today (odd/tasks/e18-membership.md S8).
export async function loadMembershipPrograms(): Promise<MembershipProgram[]> {
  const supabase = await createServerSupabase();
  return createSupabaseMyProgramsRepository(supabase).list();
}
