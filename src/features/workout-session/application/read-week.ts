import type { Environment, Today } from "../domain/workout";
import type { WorkoutRepository } from "./ports";
import { readToday } from "./read-today";

type ReadyToday = Extract<Today, { status: "ready" }>;

export type Week = { environment: Environment; days: ReadyToday[] };

const READS = [
  "activeEnrollment",
  "profile",
  "block",
  "weekPublished",
  "unpublishedVersions",
  "blockProgression",
  "routinesForBlock",
  "days",
  "exercises",
  "completedDays",
  "openSession",
  "loggedSets",
  "latestSetValues",
  "recentSessions",
  "latestWeeklyFatigue",
  "sessionDiary",
  "purchasedBlocks",
] as const satisfies readonly (keyof WorkoutRepository)[];

// The days of a week share their enrollment, block, routines and check-ins: each read with the same
// arguments runs once. Writes are passed through untouched.
function memoizeReads(repository: WorkoutRepository): WorkoutRepository {
  const cache = new Map<string, Promise<unknown>>();
  const memoized = { ...repository };
  for (const name of READS) {
    const read = repository[name] as (...args: unknown[]) => Promise<unknown>;
    (memoized as Record<string, unknown>)[name] = (...args: unknown[]) => {
      const key = `${name}:${JSON.stringify(args)}`;
      if (!cache.has(key)) cache.set(key, read.apply(repository, args));
      return cache.get(key);
    };
  }
  return memoized;
}

const DAYS_AT_ONCE = 2;

async function mapInBatches<T, R>(items: readonly T[], size: number, map: (item: T) => R | Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (let start = 0; start < items.length; start += size) results.push(...(await Promise.all(items.slice(start, start + size).map(map))));
  return results;
}

// Today's day she asked for, and every day of its week in the version shown (odd/tasks/e22-instant-day-switch.md
// S2): the phone switches between them without asking the server again. The day comes first, so the
// page shows it without waiting for the week; the week is read after it, and holds the day asked
// for as the same object. A day only the other version has comes in that version, like Today. No
// week when Today has no workout. A failed week read is the week's promise's failure only.
export async function readTodayWeek(
  repository: WorkoutRepository,
  request: { userId: string; today: string; dayIndex: number | null; environment: Environment | null },
): Promise<{ today: Today; week: Promise<ReadyToday[]> }> {
  const reads = memoizeReads(repository);
  const today = await readToday(reads, request);
  if (today.status !== "ready") return { today, week: Promise.resolve([]) };
  const environment = request.environment ?? today.environment;
  // The day asked for was already read in the version asked for (or Today's default, the same one).
  // The other days, a few at a time: each day is several requests, and a burst of them all makes the
  // database's gateway drop connections ("other side closed").
  const week = mapInBatches<(typeof today.days)[number], Today>(today.days, DAYS_AT_ONCE, (day) =>
    day.dayIndex === today.day.dayIndex ? today : readToday(reads, { ...request, environment, dayIndex: day.dayIndex }),
  ).then((days) => days.filter((day): day is ReadyToday => day.status === "ready"));
  // A caller that never awaits the week (Today redirected) leaves no unhandled rejection.
  week.catch(() => undefined);
  return { today, week };
}

// Every day of her current week as Today would show it (odd/tasks/e20-offline-today.md S2): the
// phone keeps this copy to open Today offline. The days open in the version she switched to
// (`environment`), else the one Today opens by default; a day only the other version has comes in
// that version, like Today. Null when Today has no workout.
export async function readWeek(repository: WorkoutRepository, request: { userId: string; today: string; environment: Environment | null }): Promise<Week | null> {
  const { today, week } = await readTodayWeek(repository, { ...request, dayIndex: null });
  if (today.status !== "ready") return null;
  return { environment: request.environment ?? today.environment, days: await week };
}
