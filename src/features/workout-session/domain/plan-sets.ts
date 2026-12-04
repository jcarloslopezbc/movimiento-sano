import type { SetGroup, SetUnit } from "@/features/program/domain/day-exercise";

// The sets she will log for an exercise: the scheme's groups expanded, one row per set, numbered
// from 1 (odd/tasks/e5-workout-session.md S3). Minutes groups are logged in seconds.
export type PlannedSet = { setIndex: number; unit: SetUnit; target: string | null };

function targetOf(group: SetGroup): string | null {
  if (group.amount === "max") return null;
  const factor = group.unit === "minutes" ? 60 : 1;
  const from = group.amount * factor;
  return group.amountMax ? `${from}-${group.amountMax * factor}` : String(from);
}

export function planSets(scheme: readonly SetGroup[]): PlannedSet[] {
  const sets: PlannedSet[] = [];
  for (const group of scheme) {
    for (let i = 0; i < group.count; i++) sets.push({ setIndex: sets.length + 1, unit: group.unit, target: targetOf(group) });
  }
  return sets;
}
