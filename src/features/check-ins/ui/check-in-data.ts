import "server-only";

import { redirect } from "next/navigation";

import { LOGIN_PATH } from "@/features/auth/domain/route-guard";
import { accessToday } from "@/features/workout-session/domain/today";
import { readBunnyEmbedEnv } from "@/features/workout-session/infrastructure/bunny-embed";
import { playerUrl } from "@/features/workout-session/infrastructure/video-player";
import type { PlayableVideo } from "@/features/workout-session/ui/today-data";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { type CheckInState, readCheckIn } from "../application/check-in";
import { createSupabaseCheckInRepository } from "../infrastructure/supabase-check-in-repository";

export type CheckInPage =
  | { status: "none" }
  | (Omit<Extract<CheckInState, { status: "ready" }>, "suggested"> & { suggested: PlayableVideo | null });

// The check-in screen's data and the Today prompt (odd/tasks/e7-check-ins.md S3): her own rows
// through the student client; the suggested video becomes a signed player URL only here.
export async function loadCheckIn(): Promise<CheckInPage> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  if (typeof userId !== "string") redirect(LOGIN_PATH);
  const state = await readCheckIn(createSupabaseCheckInRepository(supabase), { userId, today: accessToday() });
  if (state.status !== "ready") return state;
  const { suggested, ...rest } = state;
  return { ...rest, suggested: suggested ? { title: suggested.title, url: playerUrl(suggested, readBunnyEmbedEnv()) } : null };
}
