// Seed plan for the base gym routine (odd/tasks/e2-routine-standard.md S6, S7, T3). Pure: validates
// the committed JSON and maps its rows to the CMS inputs; seed-content.ts does the I/O.
//
// Every value goes through the CMS parsers (src/features/program/domain), so the file can only say
// what the CMS notation accepts: the notation is never re-implemented here.

import { z } from "zod";

import { type DayExerciseInput, parseDayExerciseInput } from "../../src/features/program/domain/day-exercise.ts";
import { type DayInput, parseDayInput, parseTemplateInput, type TemplateInput } from "../../src/features/program/domain/routine.ts";

// Values as the CMS forms hold them: text, or a number written as a number.
const formValue = z.union([z.string(), z.number()]).transform(String);

const rowSchema = z.object({
  exercise: z.string().min(1),
  alternative: z.string().min(1).optional(),
  setsScheme: formValue,
  restSeconds: formValue.optional(),
  restSecondsMax: formValue.optional(),
  tempo: z.string().optional(),
  intensityType: z.string().optional(),
  intensityValue: formValue.optional(),
  intensityValueMax: formValue.optional(),
  secondIntensityType: z.string().optional(),
  secondIntensityValue: formValue.optional(),
  secondIntensityValueMax: formValue.optional(),
  perSide: z.string().optional(),
  goalTag: z.string().optional(),
  supersetGroup: z.string().optional(),
  requiresReview: z.boolean().optional(),
  notesMd: z.string().optional(),
});

const daySchema = z.object({
  weekFrom: formValue,
  weekTo: formValue,
  dayIndex: formValue,
  title: z.string(),
  exercises: z.array(rowSchema).min(1),
});

const planSchema = z.object({
  source: z.string(),
  programSlug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  routine: z.object({
    title: z.string(),
    environment: z.string(),
    // Left out: the routine serves every level.
    level: z.string().optional(),
    coverWeeks: formValue,
    progressionMd: z.string().optional(),
    // Left out: published (the column default).
    isPublished: z.boolean().optional(),
  }),
  // Blocks the routine is mapped to: block position and the routine week before its first week.
  blocks: z.array(z.object({ position: z.number().int().min(1), weekOffset: z.number().int().min(0) })).default([]),
  exercises: z.array(z.string().min(1)),
  days: z.array(daySchema),
});

export type PlanRow = z.infer<typeof rowSchema>;
export type PlanDay = Omit<z.infer<typeof daySchema>, "weekFrom" | "weekTo" | "dayIndex"> & DayInput;
export type RoutinePlan = Omit<z.infer<typeof planSchema>, "routine" | "days"> & {
  routine: TemplateInput;
  days: PlanDay[];
};
export type RoutineBlockMapping = { position: number; weekOffset: number };

// The base file is standard content: nothing of the person or the channel it was written for.
const PERSONAL_DATA = /\b(lau|whatsapp|pilates|plantilla)\b/i;

// Catalog names match ignoring case and surrounding spaces, as the CMS list does.
export function exerciseKey(name: string): string {
  return name.trim().toLocaleLowerCase("es");
}

// The CMS input of a row; `idOf` gives the catalog id of an exercise name. Throws on a row the CMS refuses.
export function dayExerciseInput(row: PlanRow, idOf: (name: string) => string): DayExerciseInput {
  const parsed = parseDayExerciseInput({
    ...row,
    exerciseId: idOf(row.exercise),
    alternativeExerciseId: row.alternative ? idOf(row.alternative) : undefined,
    requiresReview: row.requiresReview ?? false,
  });
  if (!parsed.ok) throw new Error(`Invalid exercise row "${row.exercise}": ${JSON.stringify(parsed.errors)}`);
  return parsed.value;
}

export function parseRoutinePlan(json: unknown): RoutinePlan {
  const data = planSchema.parse(json);
  if (PERSONAL_DATA.test(JSON.stringify(data))) throw new Error("Personal data in the plan (a name, channel or class of the source document).");

  const template = parseTemplateInput(data.routine);
  if (!template.ok) throw new Error(`Invalid routine: ${JSON.stringify(template.errors)}`);

  const ids = new Map<string, string>();
  for (const name of data.exercises) {
    const key = exerciseKey(name);
    if (ids.has(key)) throw new Error(`Repeated exercise: ${name}`);
    // Stand-in id of the right shape: only the seed knows the real ones.
    ids.set(key, `00000000-0000-4000-8000-${String(ids.size + 1).padStart(12, "0")}`);
  }
  const idOf = (name: string) => {
    const id = ids.get(exerciseKey(name));
    if (!id) throw new Error(`Unknown exercise: ${name}`);
    return id;
  };

  const seen = new Set<string>();
  const days = data.days.map((raw): PlanDay => {
    const day = parseDayInput(raw, template.value.coverWeeks);
    if (!day.ok) throw new Error(`Invalid day (weeks ${raw.weekFrom}-${raw.weekTo}, day ${raw.dayIndex}): ${JSON.stringify(day.errors)}`);
    const key = `${day.value.weekFrom}#${day.value.dayIndex}`;
    if (seen.has(key)) throw new Error(`Repeated day: weeks from ${day.value.weekFrom}, day ${day.value.dayIndex}`);
    seen.add(key);
    for (const row of raw.exercises) dayExerciseInput(row, idOf);
    return { ...day.value, exercises: raw.exercises };
  });

  const positions = data.blocks.map((block) => block.position);
  if (new Set(positions).size !== positions.length) throw new Error("A block is mapped twice");
  return { source: data.source, programSlug: data.programSlug, routine: template.value, blocks: data.blocks, exercises: data.exercises, days };
}
