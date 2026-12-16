import type { Environment, Today } from "../domain/workout";
import type { WorkoutRepository } from "./ports";
import { readToday } from "./read-today";

type ReadyToday = Extract<Today, { status: "ready" }>;

export type Week = { environment: Environment; days: ReadyToday[] };

const READS = [
  "activeEnrollment",
  "profile",
  "block",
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

// Today's day she asked for and every day of its week, in the version shown (odd/tasks/e22-instant-day-switch.md
// S2): the phone switches between them without asking the server again. The day asked for is the
// same object in the week. A day only the other version has comes in that version, like Today. No
// week when Today has no workout.
export async function readTodayWeek(
  repository: WorkoutRepository,
  request: { userId: string; today: string; dayIndex: number | null; environment: Environment | null },
): Promise<{ today: Today; week: ReadyToday[] }> {
  const reads = memoizeReads(repository);
  const today = await readToday(reads, request);
  if (today.status !== "ready") return { today, week: [] };
  const environment = request.environment ?? today.environment;
  const days = await Promise.all(
    today.days.map((day) =>
      // The day asked for was already read in the version asked for (or Today's default, the same one).
      day.dayIndex === today.day.dayIndex ? today : readToday(reads, { ...request, environment, dayIndex: day.dayIndex }),
    ),
  );
  return { today, week: days.filter((day): day is ReadyToday => day.status === "ready") };
}

// Every day of her current week as Today would show it (odd/tasks/e20-offline-today.md S2): the
// phone keeps this copy to open Today offline. The days open in the version she switched to
// (`environment`), else the one Today opens by default; a day only the other version has comes in
// that version, like Today. Null when Today has no workout.
export async function readWeek(repository: WorkoutRepository, request: { userId: string; today: string; environment: Environment | null }): Promise<Week | null> {
  const { today, week } = await readTodayWeek(repository, { ...request, dayIndex: null });
  if (today.status !== "ready") return null;
  return { environment: request.environment ?? today.environment, days: week };
}
