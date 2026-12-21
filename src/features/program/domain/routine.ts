// Routines of a program (docs/technical-spec.md §4.1): a template per environment and level (or for
// every level), its
// training days (a day repeats over a range of routine weeks) and the mapping of each block to
// the routine weeks it uses. Pure validation, no I/O. Enums mirror the database.

import type { LinkedVideo } from "./video";
import {
  checked,
  collect,
  type FieldResult,
  integer,
  oneOf,
  type Raw,
  requiredText,
  text,
  type Validated, optionalText } from "./validation";

export const TRAINING_ENVIRONMENTS = ["gym", "home"] as const;
export type TrainingEnvironment = (typeof TRAINING_ENVIRONMENTS)[number];

export const TRAINING_LEVELS = ["basic", "intermediate", "advanced"] as const;
export type TrainingLevel = (typeof TRAINING_LEVELS)[number];

export const DAYS_PER_WEEK = 5;
// Largest value of a Postgres `smallint` column (cover_weeks, weeks, offsets).
const MAX_SMALLINT = 32_767;

export type TemplateInput = {
  environment: TrainingEnvironment;
  // null: the routine serves every level.
  level: TrainingLevel | null;
  title: string;
  coverWeeks: number;
  // How the routine progresses week by week (Markdown), optional.
  progressionMd: string | null;
  // Students read the days of a published version only (odd/tasks/e27-strength-launch.md S6). Left
  // out when the form did not send it, so the column keeps its value (true for a new routine).
  isPublished?: boolean;
};

export type DayInput = {
  weekFrom: number;
  weekTo: number;
  dayIndex: number;
  title: string;
};

export type BlockMappingInput = {
  blockId: string;
  weekOffset: number;
};

export type WorkoutDay = DayInput & { id: string; templateId: string; videoId: string | null; video: LinkedVideo | null };
export type BlockMapping = BlockMappingInput & { id: string; templateId: string };
export type WorkoutTemplate = TemplateInput & {
  id: string;
  isPublished: boolean;
  programId: string;
  days: WorkoutDay[];
  blocks: BlockMapping[];
};

export function parseTemplateInput(raw: Raw<TemplateInput>): Validated<TemplateInput> {
  return collect<TemplateInput>({
    environment: oneOf(TRAINING_ENVIRONMENTS, raw.environment),
    level: text(raw.level) ? oneOf(TRAINING_LEVELS, raw.level) : { value: null },
    title: requiredText(raw.title),
    coverWeeks: integer(raw.coverWeeks, 1, MAX_SMALLINT),
    progressionMd: optionalText(raw.progressionMd),
    isPublished: raw.isPublished === undefined ? { value: undefined } : { value: checked(raw.isPublished) },
  });
}

// The routine a student follows in each environment, from the routines of her level and those for
// every level (in their order): one of her level wins over one for every level, otherwise the first.
export function pickRoutinePerEnvironment<R extends { environment: string; level: string | null }>(routines: readonly R[]): R[] {
  const picked = new Map<string, R>();
  for (const routine of routines) {
    const current = picked.get(routine.environment);
    if (!current || (current.level === null && routine.level !== null)) picked.set(routine.environment, routine);
  }
  return routines.filter((routine) => picked.get(routine.environment) === routine);
}

// A day repeats on its weekday from weekFrom to weekTo, inside the routine's weeks.
export function parseDayInput(raw: Raw<DayInput>, coverWeeks: number): Validated<DayInput> {
  const weekFrom = integer(raw.weekFrom, 1, coverWeeks);
  let weekTo = integer(raw.weekTo, 1, coverWeeks);
  if ("value" in weekFrom && "value" in weekTo && weekTo.value < weekFrom.value) {
    weekTo = { problem: "out_of_range" };
  }
  return collect<DayInput>({
    weekFrom,
    weekTo,
    dayIndex: integer(raw.dayIndex, 1, DAYS_PER_WEEK),
    title: requiredText(raw.title),
  });
}

// A block's weeks are routine weeks weekOffset + 1 .. weekOffset + weeksPerBlock, all inside the routine.
export function parseBlockMappingInput(raw: Raw<BlockMappingInput>, coverWeeks: number, weeksPerBlock: number): Validated<BlockMappingInput> {
  const blockId = text(raw.blockId);
  const blockField: FieldResult<string> = blockId ? { value: blockId } : { problem: "required" };
  return collect<BlockMappingInput>({
    blockId: blockField,
    // A routine shorter than a block (max < 0) accepts no offset at all.
    weekOffset: integer(raw.weekOffset, 0, coverWeeks - weeksPerBlock),
  });
}

export function weeksOfBlock(weekOffset: number, weeksPerBlock: number): { from: number; to: number } {
  return { from: weekOffset + 1, to: weekOffset + weeksPerBlock };
}
