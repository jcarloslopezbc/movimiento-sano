import "server-only";

import { redirect } from "next/navigation";

import { LOGIN_PATH } from "@/features/auth/domain/route-guard";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";
import { accessToday } from "@/features/workout-session/domain/today";

import { readProgress, type Progress } from "../application/read-progress";
import { createSupabaseProgressRepository } from "../infrastructure/supabase-progress-repository";

export type ProgressPage = Progress & { today: string };

// The progress screen's data (odd/tasks/e8-progress.md S6): her own rows through the student client.
export async function loadProgress(): Promise<ProgressPage> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  if (typeof userId !== "string") redirect(LOGIN_PATH);
  const today = accessToday();
  return { ...(await readProgress(createSupabaseProgressRepository(supabase), { userId, today })), today };
}
