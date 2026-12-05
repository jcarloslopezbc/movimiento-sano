import "server-only";

import { redirect } from "next/navigation";

import { LOGIN_PATH } from "@/features/auth/domain/route-guard";
import { accessToday } from "@/features/workout-session/domain/today";
import { readBunnyEmbedEnv } from "@/features/workout-session/infrastructure/bunny-embed";
import { playerUrl } from "@/features/workout-session/infrastructure/video-player";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { readLibrary } from "../application/read-library";
import type { LibraryEntry } from "../domain/library";
import { createSupabaseLibraryRepository } from "../infrastructure/supabase-library-repository";

export type PlayableEntry = Omit<LibraryEntry, "video"> & { video: { title: string; url: string; durationSeconds: number | null } };
export type LibraryPage = { status: "no_enrollment" } | { status: "ready"; items: PlayableEntry[] };

// The library screen's data: videos become signed player URLs only here, after the RLS-checked read.
export async function loadLibrary(): Promise<LibraryPage> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  if (typeof userId !== "string") redirect(LOGIN_PATH);

  const library = await readLibrary(createSupabaseLibraryRepository(supabase), { userId, today: accessToday() });
  if (library.status !== "ready") return library;

  const bunny = readBunnyEmbedEnv();
  return {
    status: "ready",
    items: library.items.map((item) => ({
      ...item,
      video: { title: item.video.title, url: playerUrl(item.video, bunny), durationSeconds: item.video.durationSeconds },
    })),
  };
}
