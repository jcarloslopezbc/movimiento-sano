import "server-only";

import { randomUUID } from "node:crypto";

import { redirect } from "next/navigation";

import { LOGIN_PATH } from "@/features/auth/domain/route-guard";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { readTodayWeek, readWeek } from "../application/read-week";
import { accessToday } from "../domain/today";
import type { Environment, Today, Video } from "../domain/workout";
import { readBunnyEmbedEnv } from "../infrastructure/bunny-embed";
import { createSupabaseWorkoutRepository } from "../infrastructure/supabase-workout-repository";
import { playerUrl } from "../infrastructure/video-player";
import { parseDayIndex, parseMode } from "./modes";
import { type SnapshotWeek, toSnapshotWeek } from "./today-snapshot";

export type PlayableVideo = { title: string; url: string };

export type TodayPage =
  | Exclude<Today, { status: "ready" }>
  | (Omit<Extract<Today, { status: "ready" }>, "day" | "exercises" | "days" | "session"> & {
      days: { dayIndex: number; title: string }[];
      day: { id: string; dayIndex: number; title: string; video: PlayableVideo | null };
      // Client id of the day's session: the open one, or a fresh id its first set opens it with.
      sessionClientId: string;
      // The student the page is for: her offline queue is kept apart from other users of the phone.
      userId: string;
      exercises: (Omit<Extract<Today, { status: "ready" }>["exercises"][number], "demoVideo"> & { demoVideo: PlayableVideo | null })[];
    });

// The Today screen: why there is no workout, or the day she asked for and every day of its week, so the
// phone switches days without asking the server again (odd/tasks/e22-instant-day-switch.md S2).
// `week` comes after `shown`, streamed to the page; `environment`: the version of the week (the one
// asked for, else Today's default).
export type TodayScreen =
  | Exclude<TodayPage, { status: "ready" }>
  | { status: "ready"; shown: Extract<TodayPage, { status: "ready" }>; week: Promise<Extract<TodayPage, { status: "ready" }>[]>; environment: Environment };

export { MODE_BY_ENVIRONMENT, parseMode } from "./modes";

type ReadyToday = Extract<Today, { status: "ready" }>;

// Videos become signed player URLs only here, after the RLS-checked read.
function toPage(today: ReadyToday, userId: string): Extract<TodayPage, { status: "ready" }> {
  const bunny = readBunnyEmbedEnv();
  const play = (video: Video | null): PlayableVideo | null => (video ? { title: video.title, url: playerUrl(video, bunny) } : null);
  const { session, ...rest } = today;
  return {
    ...rest,
    sessionClientId: session?.clientId ?? randomUUID(),
    userId,
    days: today.days.map(({ dayIndex, title }) => ({ dayIndex, title })),
    day: { id: today.day.id, dayIndex: today.day.dayIndex, title: today.day.title, video: play(today.day.video) },
    exercises: today.exercises.map((exercise) => ({ ...exercise, demoVideo: play(exercise.demoVideo) })),
  };
}

async function signedInStudent() {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  return { supabase, userId: typeof userId === "string" ? userId : null };
}

// The Today screen's data (odd/tasks/e5-workout-session.md S1, S2, S6; odd/tasks/e22-instant-day-switch.md S2).
export async function loadToday(dia: string | string[] | undefined, modo?: string | string[]): Promise<TodayScreen> {
  const { supabase, userId } = await signedInStudent();
  if (!userId) redirect(LOGIN_PATH);

  const { today, week } = await readTodayWeek(createSupabaseWorkoutRepository(supabase), {
    userId,
    today: accessToday(),
    dayIndex: parseDayIndex(dia),
    environment: parseMode(modo),
  });
  if (today.status !== "ready") return today;
  const shown = toPage(today, userId);
  // The day shown keeps its page (and its session client id) in the week.
  const pages = week.then((days) => days.map((day) => (day === today ? shown : toPage(day, userId))));
  pages.catch(() => undefined);
  return { status: "ready", shown, week: pages, environment: parseMode(modo) ?? today.environment };
}

// Her whole current week for the phone's offline copy (odd/tasks/e20-offline-today.md S2); null
// when she is signed out or Today has no workout.
export async function loadWeekSnapshot(modo: string | null): Promise<SnapshotWeek | null> {
  const { supabase, userId } = await signedInStudent();
  if (!userId) return null;

  const week = await readWeek(createSupabaseWorkoutRepository(supabase), { userId, today: accessToday(), environment: parseMode(modo ?? undefined) });
  if (!week || week.days.length === 0) return null;
  return toSnapshotWeek(week.environment, week.days.map((day) => toPage(day, userId)));
}
