// Program content edited in the CMS (docs/technical-spec.md §4.1, §7). Pure validation, no I/O.
// Enums mirror supabase/migrations/*_content_and_enrollments.sql.

import {
  checked,
  collect,
  type FieldResult,
  integer,
  MAX_INTEGER,
  number,
  INTEGER_PATTERN,
  ONE_DECIMAL_PATTERN,
  oneOf,
  optionalText,
  type Raw,
  type RawField,
  requiredText,
  SLUG_PATTERN,
  text,
  type Validated,
} from "./validation";

export type { FieldProblem, Validated } from "./validation";

// Rule ids from §6 (progression engine).
export const PROGRESSION_RULES = [
  "single_variable",
  "fatigue_gate",
  "technique_first",
  "weekly_wave",
  "load_priority",
  "volume_priority",
  "deload",
] as const;
export type ProgressionRule = (typeof PROGRESSION_RULES)[number];

// A month-long period is 1 to 12 months; a program has no ceiling on its blocks.
export const MAX_MONTHS_PER_PERIOD = 12;
export const DEFAULT_MONTHS_PER_PERIOD = 2;
// Weeks in each block of a program (odd/tasks/e24-block-length.md S1): 4 by default, or 8.
export const BLOCK_LENGTHS = [4, 8] as const;
export const DEFAULT_WEEKS_PER_BLOCK = 4;
// Public description shown in the storefront (odd/tasks/e27-strength-launch.md S2); mirrors the column check.
export const MAX_DESCRIPTION_LENGTH = 4000;
// How a program's access works (odd/tasks/e27-strength-launch.md S7): `months` ends after the offer's
// months (the default); `progress` has no end date, logging closes when she finishes what she bought.
export const ACCESS_MODES = ["months", "progress"] as const;
export type AccessMode = (typeof ACCESS_MODES)[number];
export const DEFAULT_ACCESS_MODE: AccessMode = "months";


export type ProgramInput = {
  slug: string;
  title: string;
  durationWeeks: number;
  isPublished: boolean;
  // Months (blocks) per sale period (odd/tasks/e2-sale-periods.md S1); required, so a form that
  // omits it never resets a program to the default (the new-program form starts at 2).
  monthsPerPeriod: number;
  // Weeks per block, required for the same reason: a form never resets it by omission.
  weeksPerBlock: number;
  // Public description; null clears it. Absent (undefined) = the form did not send it, so storage
  // leaves it as it is (a form that predates the field never wipes it).
  description?: string | null;
  // Pre-sale (odd/tasks/e27-strength-launch.md S4): purchases made before this Mexico City calendar day
  // (YYYY-MM-DD) start on it; null clears it. Absent (undefined) = storage leaves it as it is.
  accessFrom?: string | null;
  // Absent (undefined) = the form did not send it, so storage leaves it as it is.
  accessMode?: AccessMode;
};

export type BlockInput = {
  position: number;
  title: string;
  quote: string | null;
  goalMd: string | null;
  guidelinesMd: string | null;
  rpeMin: number | null;
  rpeMax: number | null;
  rirTarget: number | null;
  fatigueGate: number | null;
  progressionRule: ProgressionRule;
};

export type WeekInput = {
  position: number;
  focusMd: string | null;
  // Students read the days of a published week only (odd/tasks/e27-strength-launch.md S6). Left out
  // when the form did not send it, so the column keeps its value (true for a new week).
  isPublished?: boolean;
};

export type Program = ProgramInput & { id: string };
export type Block = BlockInput & { id: string; programId: string };
export type Week = WeekInput & { id: string; blockId: string; isPublished: boolean };
export type ProgramOutline = Program & { blocks: Array<Block & { weeks: Week[] }> };


function blockLength(raw: RawField): FieldResult<number> {
  const length = integer(raw, 1, MAX_INTEGER);
  if ("problem" in length) return length;
  return (BLOCK_LENGTHS as readonly number[]).includes(length.value) ? length : { problem: "invalid" };
}

function description(raw: RawField): FieldResult<string | null | undefined> {
  if (raw === undefined) return { value: undefined };
  const value = text(raw);
  if ([...value].length > MAX_DESCRIPTION_LENGTH) return { problem: "out_of_range" };
  return { value: value || null };
}

const CALENDAR_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

function accessFrom(raw: RawField): FieldResult<string | null | undefined> {
  if (raw === undefined) return { value: undefined };
  const value = text(raw);
  if (!value) return { value: null };
  const match = CALENDAR_DAY.exec(value);
  if (!match) return { problem: "invalid" };
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  const real = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return real ? { value } : { problem: "invalid" };
}

function accessMode(raw: RawField): FieldResult<AccessMode | undefined> {
  if (raw === undefined || !text(raw)) return { value: undefined };
  return oneOf(ACCESS_MODES, raw);
}

export function parseProgramInput(raw: Raw<ProgramInput>): Validated<ProgramInput> {
  const slug = text(raw.slug).toLowerCase();
  return collect<ProgramInput>({
    slug: !slug ? { problem: "required" } : SLUG_PATTERN.test(slug) ? { value: slug } : { problem: "invalid" },
    title: requiredText(raw.title),
    durationWeeks: integer(raw.durationWeeks, 1, MAX_INTEGER),
    isPublished: { value: checked(raw.isPublished) },
    monthsPerPeriod: integer(raw.monthsPerPeriod, 1, MAX_MONTHS_PER_PERIOD),
    weeksPerBlock: blockLength(raw.weeksPerBlock),
    description: description(raw.description),
    accessFrom: accessFrom(raw.accessFrom),
    accessMode: accessMode(raw.accessMode),
  });
}

export function parseBlockInput(raw: Raw<BlockInput>): Validated<BlockInput> {
  const rpe = (field: RawField) => number(field, { min: 1, max: 10, pattern: ONE_DECIMAL_PATTERN, required: false });
  const rpeMin = rpe(raw.rpeMin);
  let rpeMax = rpe(raw.rpeMax);
  if ("value" in rpeMin && "value" in rpeMax && rpeMin.value !== null && rpeMax.value !== null && rpeMin.value > rpeMax.value) {
    rpeMax = { problem: "out_of_range" };
  }
  return collect<BlockInput>({
    position: integer(raw.position, 1, MAX_INTEGER),
    title: requiredText(raw.title),
    quote: optionalText(raw.quote),
    goalMd: optionalText(raw.goalMd),
    guidelinesMd: optionalText(raw.guidelinesMd),
    rpeMin,
    rpeMax,
    rirTarget: number(raw.rirTarget, { min: 0, max: 10, pattern: INTEGER_PATTERN, required: false }),
    fatigueGate: number(raw.fatigueGate, { min: 1, max: 10, pattern: INTEGER_PATTERN, required: false }),
    progressionRule: oneOf(PROGRESSION_RULES, raw.progressionRule),
  });
}

// A block's weeks run 1..the program's block length.
export function parseWeekInput(raw: Raw<WeekInput>, weeksPerBlock: number): Validated<WeekInput> {
  return collect<WeekInput>({
    position: integer(raw.position, 1, weeksPerBlock),
    focusMd: optionalText(raw.focusMd),
    isPublished: raw.isPublished === undefined ? { value: undefined } : { value: checked(raw.isPublished) },
  });
}

// Drag-and-drop: moves one item and renumbers the whole list from 1, so positions stay
// contiguous. Null when either index is outside the list.
export function reorder(ids: readonly string[], from: number, to: number): Array<{ id: string; position: number }> | null {
  if (from < 0 || from >= ids.length || to < 0 || to >= ids.length) return null;
  const next = [...ids];
  next.splice(to, 0, ...next.splice(from, 1));
  return next.map((id, index) => ({ id, position: index + 1 }));
}
