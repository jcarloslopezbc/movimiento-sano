// In-place patch of the staging demo content (no wipe): home days get exercises, gym days lose
// their day video, and the gym exercises get a demo video. Pure: patch-demo.ts does the I/O.

import type { DayExercise, DayExerciseInput } from "../../src/features/program/domain/day-exercise.ts";
import type { TrainingEnvironment, TrainingLevel } from "../../src/features/program/domain/routine.ts";

export type PatchDay = { id: string; weekFrom: number; weekTo: number; dayIndex: number; videoId: string | null; exerciseCount: number };
export type PatchTemplate = { id: string; environment: TrainingEnvironment; level: TrainingLevel | null; days: PatchDay[] };
export type DemoPatch = {
  // Gym days that still show a day video.
  clearVideos: Array<{ templateId: string; dayId: string }>;
  // Empty home days and the gym day (same level, same day of the week, covering the home week)
  // whose exercises they receive.
  copies: Array<{ fromDayId: string; toDayId: string }>;
};

export function planDemoPatch(templates: readonly PatchTemplate[]): DemoPatch {
  const clearVideos = templates
    .filter((template) => template.environment === "gym")
    .flatMap((template) => template.days.filter((day) => day.videoId !== null).map((day) => ({ templateId: template.id, dayId: day.id })));

  const copies: DemoPatch["copies"] = [];
  for (const home of templates.filter((template) => template.environment === "home")) {
    const gym = templates.find((template) => template.environment === "gym" && template.level === home.level);
    if (!gym) continue;
    for (const day of home.days.filter((d) => d.exerciseCount === 0)) {
      const source = gym.days.find((d) => d.dayIndex === day.dayIndex && d.weekFrom <= day.weekFrom && day.weekFrom <= d.weekTo && d.exerciseCount > 0);
      if (source) copies.push({ fromDayId: source.id, toDayId: day.id });
    }
  }
  return { clearVideos, copies };
}

// The input that recreates a stored day exercise in another day.
export function copyInput(row: DayExercise): DayExerciseInput {
  const { exerciseId, alternativeExerciseId, setsScheme, restSeconds, restSecondsMax, tempo, intensityType, intensityValue, intensityValueMax, goalTag, supersetGroup, requiresReview, notesMd } = row;
  return { exerciseId, alternativeExerciseId, setsScheme, restSeconds, restSecondsMax, tempo, intensityType, intensityValue, intensityValueMax, goalTag, supersetGroup, requiresReview, notesMd };
}

export type CollapseTemplate = { id: string; environment: TrainingEnvironment; level: TrainingLevel | null; title: string };
export type DemoCollapse = {
  // Routines that become "every level", with their title without the level suffix.
  keep: Array<{ id: string; title: string }>;
  // Routines of the other levels, now redundant.
  drop: string[];
};

// One routine per environment for every level (odd/tasks/routine-all-levels.md): the basic copy
// (or one already for every level) stays, the per-level copies of the demo go.
export function planCollapse(templates: readonly CollapseTemplate[]): DemoCollapse {
  const keep: DemoCollapse["keep"] = [];
  const drop: string[] = [];
  for (const environment of new Set(templates.map((t) => t.environment))) {
    const own = templates.filter((t) => t.environment === environment);
    const kept = own.find((t) => t.level === null) ?? own.find((t) => t.level === "basic") ?? own[0]!;
    if (kept.level !== null) keep.push({ id: kept.id, title: kept.title.replace(/\s*·\s*(básico|intermedio|avanzado)$/, "") });
    drop.push(...own.filter((t) => t !== kept).map((t) => t.id));
  }
  return { keep, drop };
}
