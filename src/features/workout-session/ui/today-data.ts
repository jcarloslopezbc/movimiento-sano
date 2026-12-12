import "server-only";

import { randomUUID } from "node:crypto";

import { redirect } from "next/navigation";

import { LOGIN_PATH } from "@/features/auth/domain/route-guard";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { readToday } from "../application/read-today";
import { readWeek } from "../application/read-week";
import { accessToday } from "../domain/today";
import type { Environment, Today, Video } from "../domain/workout";
import { readBunnyEmbedEnv } from "../infrastructure/bunny-embed";
import { createSupabaseWorkoutRepository } from "../infrastructure/supabase-workout-repository";
import { playerUrl } from "../infrastructure/video-player";
import { type SnapshotWeek, toSnapshotDay } from "./today-snapshot";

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

function parseDayIndex(raw: string | string[] | undefined): number | null {
  const value = typeof raw === "string" ? Number(raw) : NaN;
  return Number.isInteger(value) && value >= 1 && value <= 5 ? value : null;
}

// The `modo` query value of each version of a day (odd/tasks/e14-wix-parity.md S1).
export const MODE_BY_ENVIRONMENT: Record<Environment, string> = { home: "casa", gym: "maquinas" };

export function parseMode(raw: string | string[] | undefined): Environment | null {
  const entry = Object.entries(MODE_BY_ENVIRONMENT).find(([, mode]) => mode === raw);
  return entry ? (entry[0] as Environment) : null;
}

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

// The Today screen's data (odd/tasks/e5-workout-session.md S1, S2, S6).
export async function loadToday(dia: string | string[] | undefined, modo?: string | string[]): Promise<TodayPage> {
  const { supabase, userId } = await signedInStudent();
  if (!userId) redirect(LOGIN_PATH);

  const today = await readToday(createSupabaseWorkoutRepository(supabase), { userId, today: accessToday(), dayIndex: parseDayIndex(dia), environment: parseMode(modo) });
  return today.status === "ready" ? toPage(today, userId) : today;
}

// Her whole current week for the phone's offline copy (odd/tasks/e20-offline-today.md S2); null
// when she is signed out or Today has no workout.
export async function loadWeekSnapshot(modo: string | null): Promise<SnapshotWeek | null> {
  const { supabase, userId } = await signedInStudent();
  if (!userId) return null;

  const week = await readWeek(createSupabaseWorkoutRepository(supabase), { userId, today: accessToday(), environment: parseMode(modo ?? undefined) });
  const days = week?.days.map((day) => toSnapshotDay(toPage(day, userId))) ?? [];
  if (!week || days.length === 0) return null;
  return { environment: week.environment, blockPosition: days[0]!.blockPosition, weekInBlock: days[0]!.weekInBlock, days };
}
