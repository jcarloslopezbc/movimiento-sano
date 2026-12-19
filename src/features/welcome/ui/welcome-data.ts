import "server-only";

import { cache } from "react";

import { accessToday } from "@/features/workout-session/domain/today";
import { readBunnyEmbedEnv } from "@/features/workout-session/infrastructure/bunny-embed";
import { playerUrl } from "@/features/workout-session/infrastructure/video-player";
import type { PlayableVideo } from "@/features/workout-session/ui/today-data";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { readWelcome, type StudentWelcome } from "../application/welcome";
import { createSupabaseWelcomeRepository } from "../infrastructure/supabase-welcome-repository";

export type WelcomePage = Omit<StudentWelcome, "video"> & { video: PlayableVideo | null };

// The welcome of her program (odd/tasks/e14-wix-parity.md S2) and whether she opened it since its last
// change (odd/tasks/e23-welcome-unread.md); the video becomes a signed player URL only here, after the
// RLS-checked read. Null without a session, an enrollment or a welcome. Read once per request: Today
// asks for it in the card and in the header link.
export const loadWelcome = cache(async (): Promise<WelcomePage | null> => {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  if (typeof userId !== "string") return null;
  const welcome = await readWelcome(createSupabaseWelcomeRepository(supabase), { userId, today: accessToday() });
  if (!welcome) return null;
  return { ...welcome, video: welcome.video ? { title: welcome.video.title, url: playerUrl(welcome.video, readBunnyEmbedEnv()) } : null };
});
