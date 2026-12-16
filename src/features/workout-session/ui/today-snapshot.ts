import type { StoredEntry } from "../application/sync-queue";
import { nextDayIndex } from "../domain/today";
import type { Environment } from "../domain/workout";
import { overlayQueue } from "./offline-today";
import type { TodayPage } from "./today-data";

// The copy of her week the phone keeps to open Today offline (odd/tasks/e20-offline-today.md S2, S8).
// Videos keep only their title: their signed player URLs expire (docs/technical-spec.md §5.5), and
// an offline phone cannot play them anyway. The session diary is left out (online only, S6).

type ReadyPage = Extract<TodayPage, { status: "ready" }>;

export type SnapshotVideo = { title: string };

export type SnapshotDay = Omit<ReadyPage, "day" | "exercises" | "diary"> & {
  day: Omit<ReadyPage["day"], "video"> & { video: SnapshotVideo | null };
  exercises: (Omit<ReadyPage["exercises"][number], "demoVideo"> & { demoVideo: SnapshotVideo | null })[];
  diary: null;
};

// Every day of one version of her week, by day index. `endsOn`: the calendar week end copies saved
// before odd/tasks/e21-week-by-completion.md kept; no longer written nor read.
export type SnapshotWeek = { environment: Environment; blockPosition: number; weekInBlock: number; endsOn?: string; days: SnapshotDay[] };

// One per phone user, keyed by `userId`; `environment` is the version she used last.
export type TodaySnapshot = { userId: string; savedAt: number; environment: Environment; weeks: Partial<Record<Environment, SnapshotWeek>> };

const titleOnly = (video: { title: string } | null): SnapshotVideo | null => (video ? { title: video.title } : null);

export function toSnapshotDay(page: ReadyPage): SnapshotDay {
  return {
    ...page,
    day: { ...page.day, video: titleOnly(page.day.video) },
    exercises: page.exercises.map((exercise) => ({ ...exercise, demoVideo: titleOnly(exercise.demoVideo) })),
    diary: null,
  };
}

// A week of Today's pages as the phone keeps it.
export function toSnapshotWeek(environment: Environment, pages: readonly ReadyPage[]): SnapshotWeek {
  const days = pages.map(toSnapshotDay);
  return { environment, blockPosition: days[0]!.blockPosition, weekInBlock: days[0]!.weekInBlock, days };
}

// Her fresh week replaces the same version; the other version stays while it is the same block and
// week, with the completed days she has now (a day counts as completed in either version).
export function mergeSnapshot(previous: TodaySnapshot | null, userId: string, week: SnapshotWeek, savedAt: number): TodaySnapshot {
  const weeks: TodaySnapshot["weeks"] = { [week.environment]: week };
  const progress = week.days[0];
  for (const [environment, other] of Object.entries(previous?.userId === userId ? previous.weeks : {}) as [Environment, SnapshotWeek][]) {
    if (environment === week.environment || other.blockPosition !== week.blockPosition || other.weekInBlock !== week.weekInBlock || !progress) continue;
    weeks[environment] = { ...other, days: other.days.map((day) => ({ ...day, completedDays: progress.completedDays, nextDayIndex: progress.nextDayIndex })) };
  }
  return { userId, savedAt, environment: week.environment, weeks };
}

// What the server just accepted, written into her copy on the phone (odd/tasks/e20-offline-today.md
// S2, review R3-001): her sets on their days, and a finished day completed in every version, with the
// next day moved on. No network needed, so the copy is right even if she closes the app at once.
export function applySent(snapshot: TodaySnapshot, sent: readonly StoredEntry[]): TodaySnapshot {
  const finished = new Set(sent.filter((entry) => entry.kind === "finish").map((entry) => entry.input.dayId));
  const weeks = Object.values(snapshot.weeks);
  const newlyCompleted = weeks.flatMap((week) => week.days.filter((day) => finished.has(day.day.id)).map((day) => day.day.dayIndex));
  const complete = (day: SnapshotDay): SnapshotDay => {
    if (newlyCompleted.length === 0) return day;
    const completedDays = [...new Set([...day.completedDays, ...newlyCompleted])].sort((a, b) => a - b);
    return { ...day, completedDays, nextDayIndex: nextDayIndex(day.days.map(({ dayIndex }) => dayIndex), completedDays) ?? day.nextDayIndex };
  };
  return {
    ...snapshot,
    weeks: Object.fromEntries(
      Object.entries(snapshot.weeks).map(([environment, week]) => [environment, { ...week, days: week.days.map((day) => complete(overlayQueue(day, sent))) }]),
    ) as TodaySnapshot["weeks"],
  };
}
