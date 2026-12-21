import "server-only";

import { redirect } from "next/navigation";

import { LOGIN_PATH } from "@/features/auth/domain/route-guard";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { readWeekOpening } from "../application/week-opening";
import { accessToday, type Position } from "../domain/today";
import { createSupabaseWorkoutRepository } from "../infrastructure/supabase-workout-repository";

// The week she would move to, when it is not published yet (odd/tasks/e27-strength-launch.md S6): its
// number in the block; null when it is open.
export async function loadClosedWeek(to: Position): Promise<number | null> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  if (typeof userId !== "string") redirect(LOGIN_PATH);
  const opening = await readWeekOpening(createSupabaseWorkoutRepository(supabase), { userId, today: accessToday(), to });
  return opening.open ? null : opening.weekInBlock;
}
