import { programWeekEndsOn } from "../domain/today";
import type { Environment, Today } from "../domain/workout";
import type { WorkoutRepository } from "./ports";
import { readToday } from "./read-today";

type ReadyToday = Extract<Today, { status: "ready" }>;

// `endsOn`: the last day of her program week (YYYY-MM-DD), after which this week is out of date.
export type Week = { environment: Environment; endsOn: string; days: ReadyToday[] };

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

// Every day of her current week as Today would show it (odd/tasks/e20-offline-today.md S2): the
// phone keeps this copy to open Today offline. The days open in the version she switched to
// (`environment`), else the one Today opens by default; a day only the other version has comes in
// that version, like Today. Null when Today has no workout.
export async function readWeek(repository: WorkoutRepository, request: { userId: string; today: string; environment: Environment | null }): Promise<Week | null> {
  const reads = memoizeReads(repository);
  const first = await readToday(reads, { ...request, dayIndex: null });
  if (first.status !== "ready") return null;
  const environment = request.environment ?? first.environment;
  const days = await Promise.all(
    first.days.map((day) => (day.dayIndex === first.day.dayIndex && first.environment === environment ? first : readToday(reads, { ...request, environment, dayIndex: day.dayIndex }))),
  );
  const enrollment = await reads.activeEnrollment(request.userId, request.today);
  const endsOn = programWeekEndsOn(enrollment!.startsOn, request.today);
  return { environment, endsOn, days: days.filter((day): day is ReadyToday => day.status === "ready") };
}
