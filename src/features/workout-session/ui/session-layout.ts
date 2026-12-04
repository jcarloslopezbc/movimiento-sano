import type { SetGroup } from "@/features/program/domain/day-exercise";

import { planSets } from "../domain/plan-sets";

// Layout facts of the Today screen (Stitch "Entrenamiento de Hoy"): the "x/N series" counter
// and the rails that tie the exercises of a superset together.

export function countPlannedSets(exercises: readonly { setsScheme: readonly SetGroup[] }[]): number {
  return exercises.reduce((total, exercise) => total + planSets(exercise.setsScheme).length, 0);
}

export function setKey(dayExerciseId: string, setIndex: number): string {
  return `${dayExerciseId}:${setIndex}`;
}

// Keys of the sets already saved. A set saved under an index the plan no longer has (the coach
// shortened the scheme) is left out, so the counter never passes the total.
export function savedSetKeys(
  exercises: readonly { id: string; setsScheme: readonly SetGroup[]; loggedSets: readonly { setIndex: number }[] }[],
): string[] {
  return exercises.flatMap((exercise) => {
    const planned = planSets(exercise.setsScheme).length;
    return exercise.loggedSets.filter((set) => set.setIndex <= planned).map((set) => setKey(exercise.id, set.setIndex));
  });
}

export type SupersetRail = { group: string | null; first: boolean };

// Consecutive exercises with the same superset letter share one rail; `first` carries its label.
export function supersetRails(exercises: readonly { supersetGroup: string | null }[]): SupersetRail[] {
  return exercises.map((exercise, index) => {
    const group = exercise.supersetGroup;
    return { group, first: group !== null && exercises[index - 1]?.supersetGroup !== group };
  });
}
