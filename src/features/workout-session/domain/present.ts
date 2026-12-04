import type { DayExercise } from "@/features/program/domain/day-exercise";

// Spanish text the student reads for an exercise's rest and intensity (S2).

function range(value: number, max: number | null): string {
  return max === null ? `${value}` : `${value}-${max}`;
}

export function formatRest(exercise: Pick<DayExercise, "restSeconds" | "restSecondsMax">): string | null {
  if (exercise.restSeconds === null) return null;
  return `Descanso ${range(exercise.restSeconds, exercise.restSecondsMax)} s`;
}

export function formatIntensity(exercise: Pick<DayExercise, "intensityType" | "intensityValue" | "intensityValueMax">): string | null {
  const { intensityType: type, intensityValue: value, intensityValueMax: max } = exercise;
  if (type === null || value === null) return null;
  if (type === "pct_rm") return `${range(value, max)}% RM`;
  return `${type === "rpe" ? "RPE" : "RIR"} ${range(value, max)}`;
}
