import "server-only";

import { requireStaff } from "@/features/profiles/ui/require-staff";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import type { AdminHabit } from "../application/manage-habits";
import { createSupabaseHabitAdminRepository } from "../infrastructure/supabase-habit-repository";

// What /admin/habitos shows, always after the staff check.
export async function loadHabitsPage(): Promise<AdminHabit[]> {
  await requireStaff();
  return createSupabaseHabitAdminRepository(await createServerSupabase()).allHabits();
}
