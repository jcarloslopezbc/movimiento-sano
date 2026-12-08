import "server-only";

import { accessToday } from "@/features/workout-session/domain/today";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { type HabitWeek, readHabitWeek } from "../application/habits";
import { createSupabaseHabitRepository } from "../infrastructure/supabase-habit-repository";

// Her habit week for the Today screen (odd/tasks/e14-wix-parity.md S4); null without a session.
export async function loadHabitWeek(): Promise<HabitWeek | null> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  if (typeof userId !== "string") return null;
  return readHabitWeek(createSupabaseHabitRepository(supabase), { userId, today: accessToday() });
}
