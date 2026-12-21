import "server-only";

import { redirect } from "next/navigation";

import { LOGIN_PATH } from "@/features/auth/domain/route-guard";
import { accessToday } from "@/features/workout-session/domain/today";
import { readBunnyEmbedEnv } from "@/features/workout-session/infrastructure/bunny-embed";
import { readBunnyCdnHostname, thumbnailUrl } from "@/features/workout-session/infrastructure/bunny-thumbnail";
import { playerUrl } from "@/features/workout-session/infrastructure/video-player";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { readLibrary } from "../application/read-library";
import type { LibraryCategory, LibraryEntry, WithVideo } from "../domain/library";
import { createSupabaseLibraryRepository } from "../infrastructure/supabase-library-repository";

export type PlayableEntry = WithVideo<LibraryEntry, { title: string; url: string; durationSeconds: number | null; thumbnailUrl: string | null }>;
export type PlayableSection = { category: LibraryCategory; entries: PlayableEntry[] };
export type LibraryPage =
  | { status: "no_enrollment" }
  | { status: "not_started"; programTitle: string; startsOn: string }
  | { status: "ready"; sections: PlayableSection[] };

// The library screen's data: videos become signed player URLs only here, after the RLS-checked read.
export async function loadLibrary(): Promise<LibraryPage> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  if (typeof userId !== "string") redirect(LOGIN_PATH);

  const library = await readLibrary(createSupabaseLibraryRepository(supabase), { userId, today: accessToday() });
  if (library.status !== "ready") return library;

  const bunny = readBunnyEmbedEnv();
  const cdnHostname = readBunnyCdnHostname();
  const playable = (entry: LibraryEntry): PlayableEntry => ({
    ...entry,
    video: {
      title: entry.video.title,
      url: playerUrl(entry.video, bunny),
      durationSeconds: entry.video.durationSeconds,
      thumbnailUrl: thumbnailUrl(entry.video, cdnHostname),
    },
  });
  return {
    status: "ready",
    sections: library.sections.map((section) => ({ category: section.category, entries: section.entries.map(playable) })),
  };
}
