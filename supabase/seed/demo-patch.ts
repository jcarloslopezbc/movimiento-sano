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
  const { exerciseId, alternativeExerciseId, setsScheme, restSeconds, restSecondsMax, tempo, intensityType, intensityValue, intensityValueMax, secondIntensityType, secondIntensityValue, secondIntensityValueMax, perSide, goalTag, supersetGroup, requiresReview, notesMd } = row;
  return { exerciseId, alternativeExerciseId, setsScheme, restSeconds, restSecondsMax, tempo, intensityType, intensityValue, intensityValueMax, secondIntensityType, secondIntensityValue, secondIntensityValueMax, perSide, goalTag, supersetGroup, requiresReview, notesMd };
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

// Real monthly classes from Bunny collections (user, 2026-12-19), two weeks per month, in order.
// Days 1, 2, 4 and 5 are the Monday, Tuesday, Thursday and Friday classes; day 3 (Core pilates) is
// the month's Wednesday or mobility class, or null when the month has none.
type MonthVideos = { collection: string; month: string; weeks: [number, number]; days: Record<1 | 2 | 3 | 4 | 5, string | null> };
export const MONTHLY_VIDEOS: readonly MonthVideos[] = [
  {
    collection: "fc548531-2ee4-42eb-852b-4070ffb4cd1f",
    month: "MARZO 2025",
    weeks: [1, 2],
    days: { 1: "2caada9e-4dd0-4657-8c5a-162f998dec4c", 2: "f0073453-98db-499c-be08-f026167ef983", 3: "933efdce-0a27-4695-8695-9854fbff7385", 4: "cb927e81-61f6-48b4-8fbb-8d5e5d5843d2", 5: "530203eb-941d-4b34-82c0-4af826f7db4b" },
  },
  {
    collection: "9c438769-0132-4a3f-b03e-d839467d5d17",
    month: "AGOSTO 2025",
    weeks: [3, 4],
    days: { 1: "182d7134-a4c2-485f-8c09-f1aaef727c6c", 2: "1ae1bbfe-b146-4166-b377-34813355f2d5", 3: "ace622f7-cb26-426e-85f4-dfe214e852f2", 4: "f9797435-0739-4696-bdb4-2450a97225f8", 5: "e62e08bd-b056-4a55-bc71-0d6c6cd3398f" },
  },
  {
    collection: "95b7e7b8-85c0-4b1a-be6d-1a872e9e14dc",
    month: "OCTUBRE 2025",
    weeks: [5, 6],
    days: { 1: "c53afbe4-15b9-4272-afa6-174e96793995", 2: "3cb1d7cb-a7e5-4306-851f-300bc3871999", 3: null, 4: "9e447b83-e1a2-4d7d-87eb-b04d7807aceb", 5: "8c499433-e1ee-4d1e-b08d-a3b0ac2f2d4f" },
  },
  {
    collection: "010c4b46-617d-4960-8f78-7650ce5b48e3",
    month: "NOVIEMBRE 2025",
    weeks: [7, 8],
    days: { 1: "5cbf1897-4c7b-48d5-beab-f66492764e94", 2: "1efcbce5-301d-460f-826f-e3c936575c13", 3: null, 4: "9cc276e8-e878-4f0d-98f7-6c66ddab185a", 5: "da94c063-e031-4be4-ac0e-a4ea7cf19c59" },
  },
];
// October's "BIENVENIDA" is the program's welcome video.
export const WELCOME_VIDEO = "78a08810-79ef-44d7-8f99-534285efa3c1";

export type HomeDay = { id: string; weekFrom: number; weekTo: number; dayIndex: number };

// The class of each home day (by its first week and its day); days outside the months are left alone.
export function planMonthlyVideos(homeDays: readonly HomeDay[]): { days: { dayId: string; guid: string | null }[]; welcome: string } {
  const days: { dayId: string; guid: string | null }[] = [];
  for (const day of homeDays) {
    const month = MONTHLY_VIDEOS.find((m) => m.weeks[0] <= day.weekFrom && day.weekFrom <= m.weeks[1]);
    if (!month || !(day.dayIndex in month.days)) continue;
    days.push({ dayId: day.id, guid: month.days[day.dayIndex as 1 | 2 | 3 | 4 | 5] });
  }
  return { days, welcome: WELCOME_VIDEO };
}

// Exercise demos (user, 2026-12-19): clips of the Bunny collection "Biblioteca de ejercicios"
// (48f0a473-d9ac-49e6-8d52-7c78b49b81af), by exercise name without case or accents. null: the
// collection has no clip of that movement, so the exercise shows no demo rather than a wrong one.
// Never pick demos at random: the library also holds private client recordings.
export const EXERCISE_DEMOS: Readonly<Record<string, string | null>> = {
  "peso muerto rumano": "c6fa18e0-5629-4a7d-bb64-366fa2baba77",
  "press militar": "6319d1dd-1ed0-4f37-b8c9-55038c0ff84d",
  "press militar alterno con mancuernas": "6319d1dd-1ed0-4f37-b8c9-55038c0ff84d",
  puentes: "fe89c2a3-6aa3-42bf-8e68-c8dbb10a437e",
  "remo unilateral": "0ebdc178-e78c-448a-8b41-24f97426e0c8",
  "sentadilla libre": "8d91d681-ef55-4828-a861-a050ac97cbd7",
  "sentadilla bulgara con deficit": "4f7977fe-f3ab-4a85-8597-acc7eb7773cc",
  "elevaciones frontales": "d4bb6f73-d080-40bf-98c1-ed5c6a805c2f",
  "elevaciones laterales": "5f17b649-2745-429a-92fd-3dc74a65cf24",
  "patada de gluteo en polea": "896fd91a-206f-4d9f-929f-c58aea37f676",
  "curl martillo": "fea412b1-e746-4202-bd1f-7eb89cce235b",
  "extension de piernas juntas": "442af2d4-6f70-4244-bcd4-ce6ed6972036",
  "abduccion en polea": null,
  "aduccion en maquina": null,
  "curl bayesiano unilateral": null,
  "escaladores cruzados": null,
  "flexion + escalador": null,
  "remo gorila": null,
  "step-up": null,
  "crunch de abdomen en polea alta": null,
  "cardio: escaladora, caminadora o eliptica": null,
};

export function demoKey(name: string): string {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase().replace(/\s+/g, " ");
}

// The demo of each exercise; an exercise missing from the map gets none.
export function planExerciseDemos(exercises: readonly { id: string; name: string }[]): { exerciseId: string; guid: string | null }[] {
  return exercises.map((exercise) => ({ exerciseId: exercise.id, guid: EXERCISE_DEMOS[demoKey(exercise.name)] ?? null }));
}
