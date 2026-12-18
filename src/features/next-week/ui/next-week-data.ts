import "server-only";

import { redirect } from "next/navigation";

import { LOGIN_PATH } from "@/features/auth/domain/route-guard";
import { readCheckIn } from "@/features/check-ins/application/check-in";
import { createSupabaseCheckInRepository } from "@/features/check-ins/infrastructure/supabase-check-in-repository";
import { accessToday } from "@/features/workout-session/domain/today";
import { createSupabaseWorkoutRepository } from "@/features/workout-session/infrastructure/supabase-workout-repository";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { type NextWeek, readNextWeek } from "../application/next-week";

export type NextWeekPage = NextWeek & { askCheckIn: boolean; monthly: boolean };

// The next-week screen's data (odd/tasks/e21-week-by-completion.md S3-S6) under her own session: where she
// is, where she goes, the days she left undone, and whether this week's check-in is still unanswered.
export async function loadNextWeek(): Promise<NextWeekPage> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  if (typeof userId !== "string") redirect(LOGIN_PATH);
  const request = { userId, today: accessToday() };
  const [week, checkIn] = await Promise.all([
    readNextWeek(createSupabaseWorkoutRepository(supabase), request),
    readCheckIn(createSupabaseCheckInRepository(supabase), request),
  ]);
  const ready = checkIn.status === "ready";
  return { ...week, askCheckIn: ready && checkIn.existing === null, monthly: ready && checkIn.scopes.includes("month") };
}

// Whether Today reminds her of this week's check-in (odd/tasks/e21-week-by-completion.md S3): her week
// is completed and the check-in is still unanswered.
export async function loadCheckInReminder(): Promise<{ pending: boolean; monthly: boolean }> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  if (typeof userId !== "string") return { pending: false, monthly: false };
  const checkIn = await readCheckIn(createSupabaseCheckInRepository(supabase), { userId, today: accessToday() });
  if (checkIn.status !== "ready") return { pending: false, monthly: false };
  return { pending: checkIn.prompt, monthly: checkIn.scopes.includes("month") };
}
