// Personal records and the weekly load chart (odd/tasks/e8-progress.md S2, S3). Only sets with weight
// count: time or body-weight sets carry none. Records are per exercise (`exercises.id`).

import { accessToday } from "@/features/workout-session/domain/today";

import { addDays, daysBetween } from "./dates";

export type WeightedSet = {
  exerciseId: string;
  exerciseName: string;
  weightKg: number | null;
  reps: number | null;
  startedAt: string; // start of the session that holds the set (ISO timestamp)
  blockPosition: number;
};

type Lifted = WeightedSet & { weightKg: number; date: string };

const CHART_WEEKS = 8;
const DAYS_PER_WEEK = 7;

function lifted(sets: WeightedSet[]): Lifted[] {
  return sets
    .filter((set): set is WeightedSet & { weightKg: number } => set.weightKg !== null && set.weightKg > 0)
    .map((set) => ({ ...set, date: accessToday(new Date(set.startedAt)) }));
}

// Heavier first, then more reps (no reps last), then the earliest.
function isBetter(candidate: Lifted, held: Lifted): boolean {
  if (candidate.weightKg !== held.weightKg) return candidate.weightKg > held.weightKg;
  const candidateReps = candidate.reps ?? -1;
  const heldReps = held.reps ?? -1;
  if (candidateReps !== heldReps) return candidateReps > heldReps;
  return Date.parse(candidate.startedAt) < Date.parse(held.startedAt);
}

export type PersonalRecord = { exerciseId: string; exerciseName: string; weightKg: number; reps: number | null; achievedOn: string; blockPosition: number };

export function personalRecords(sets: WeightedSet[], currentBlock: number): { records: PersonalRecord[]; setInCurrentBlock: number } {
  const best = new Map<string, Lifted>();
  for (const set of lifted(sets)) {
    const held = best.get(set.exerciseId);
    if (!held || isBetter(set, held)) best.set(set.exerciseId, set);
  }
  const records = [...best.values()]
    .map((set) => ({ exerciseId: set.exerciseId, exerciseName: set.exerciseName, weightKg: set.weightKg, reps: set.reps, achievedOn: set.date, blockPosition: set.blockPosition }))
    .sort((a, b) => a.exerciseName.localeCompare(b.exerciseName, "es"));
  return { records, setInCurrentBlock: records.filter((record) => record.blockPosition === currentBlock).length };
}

export type WeekPoint = { weekStart: string; weekEnd: string; weightKg: number; reps: number | null };
export type ExerciseSeries = { exerciseId: string; exerciseName: string; points: WeekPoint[] };

// 7-day buckets ending `today`; the heaviest set (then most reps) of each week, oldest week first.
export function weeklyTopWeights(sets: WeightedSet[], today: string): ExerciseSeries[] {
  const series = new Map<string, { exerciseName: string; weeks: Map<number, Lifted> }>();
  for (const set of lifted(sets)) {
    const daysAgo = daysBetween(set.date, today);
    if (daysAgo < 0) continue;
    const bucket = Math.floor(daysAgo / DAYS_PER_WEEK);
    if (bucket >= CHART_WEEKS) continue;
    const entry = series.get(set.exerciseId) ?? { exerciseName: set.exerciseName, weeks: new Map<number, Lifted>() };
    series.set(set.exerciseId, entry);
    const held = entry.weeks.get(bucket);
    if (!held || isBetter(set, held)) entry.weeks.set(bucket, set);
  }
  return [...series.entries()]
    .map(([exerciseId, { exerciseName, weeks }]) => ({
      exerciseId,
      exerciseName,
      points: [...weeks.entries()]
        .sort(([a], [b]) => b - a)
        .map(([bucket, set]) => ({
          weekStart: addDays(today, -(bucket * DAYS_PER_WEEK + DAYS_PER_WEEK - 1)),
          weekEnd: addDays(today, -bucket * DAYS_PER_WEEK),
          weightKg: set.weightKg,
          reps: set.reps,
        })),
    }))
    .sort((a, b) => a.exerciseName.localeCompare(b.exerciseName, "es"));
}
