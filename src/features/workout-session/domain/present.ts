import { intensitiesOf, type DayExercise, type ExerciseIntensities } from "@/features/program/domain/day-exercise";

// Spanish text the student reads for an exercise's rest and intensity (S2).

function range(value: number, max: number | null): string {
  return max === null ? `${value}` : `${value}-${max}`;
}

export function formatRest(exercise: Pick<DayExercise, "restSeconds" | "restSecondsMax">): string | null {
  if (exercise.restSeconds === null) return null;
  return `Descanso ${range(exercise.restSeconds, exercise.restSecondsMax)} s`;
}

export function formatIntensity(exercise: ExerciseIntensities): string | null {
  const parts = intensitiesOf(exercise).map(({ type, value, max }) =>
    type === "pct_rm" ? `${range(value, max)}% RM` : `${type === "rpe" ? "RPE" : "RIR"} ${range(value, max)}`,
  );
  return parts.length === 0 ? null : parts.join(" / ");
}
