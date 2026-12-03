// Exercises of a routine day (docs/technical-spec.md §1.2 row schema, §4.1 `day_exercises`).
// Pure validation, no I/O.

import {
  checked,
  collect,
  type FieldResult,
  INTEGER_PATTERN,
  number,
  ONE_DECIMAL_PATTERN,
  oneOf,
  optionalText,
  type Raw,
  type RawField,
  text,
  type Validated,
} from "./validation";

export const INTENSITY_TYPES = ["rpe", "rir", "pct_rm"] as const;
export type IntensityType = (typeof INTENSITY_TYPES)[number];

export const GOAL_TAGS = ["strength", "hypertrophy"] as const;
export type GoalTag = (typeof GOAL_TAGS)[number];

// One group of sets: `count` sets of `reps` repetitions, with an optional load hint ("50%").
// Stored in `sets_scheme` as `{ reps, count, load_hint? }` (spec §4.1).
export type SetGroup = { reps: number; count: number; loadHint?: string };

export type DayExerciseInput = {
  exerciseId: string;
  setsScheme: SetGroup[];
  restSeconds: number | null;
  tempo: string | null;
  intensityType: IntensityType | null;
  intensityValue: number | null;
  goalTag: GoalTag | null;
  supersetGroup: string | null;
  requiresReview: boolean;
  notesMd: string | null;
};

// `position` orders the exercises of one day (1 first).
export type DayExercise = DayExerciseInput & { id: string; dayId: string; position: number; exerciseName: string };

const MAX_REPS = 999;
const MAX_SETS = 99;
const MAX_REST_SECONDS = 3600;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// "15", "15×1", "10 x 3", each optionally followed by "@ load hint".
const SET_GROUP_PATTERN = /^(\d+)\s*(?:[×xX*]\s*(\d+))?\s*(?:@\s*(\S.*))?$/;

// The guide's notation (spec §1.2): groups joined by "+", each "reps×sets" (sets default 1) with
// an optional load hint after "@". Empty means no sets (cardio finishers live in the notes).
export function parseSetsScheme(raw: RawField): FieldResult<SetGroup[]> {
  const value = text(raw);
  if (!value) return { value: [] };
  const groups: SetGroup[] = [];
  for (const term of value.split("+")) {
    const match = SET_GROUP_PATTERN.exec(term.trim());
    if (!match) return { problem: "invalid" };
    const reps = Number(match[1]);
    const count = match[2] === undefined ? 1 : Number(match[2]);
    if (reps < 1 || reps > MAX_REPS || count < 1 || count > MAX_SETS) return { problem: "out_of_range" };
    const loadHint = match[3]?.trim();
    groups.push(loadHint ? { reps, count, loadHint } : { reps, count });
  }
  return { value: groups };
}

export function formatSetsScheme(groups: readonly SetGroup[]): string {
  return groups.map((group) => `${group.reps}×${group.count}${group.loadHint ? ` @${group.loadHint}` : ""}`).join(" + ");
}

function optionalOneOf<V extends string>(options: readonly V[], raw: RawField): FieldResult<V | null> {
  return text(raw) ? oneOf(options, raw) : { value: null };
}

// Scale of each intensity type: RPE 1-10 with one decimal, RIR 0-10 whole, %RM 1-100 with one decimal.
const INTENSITY_SCALES: Record<IntensityType, { min: number; max: number; pattern: RegExp }> = {
  rpe: { min: 1, max: 10, pattern: ONE_DECIMAL_PATTERN },
  rir: { min: 0, max: 10, pattern: INTEGER_PATTERN },
  pct_rm: { min: 1, max: 100, pattern: ONE_DECIMAL_PATTERN },
};

function intensity(
  rawType: RawField,
  rawValue: RawField,
): { type: FieldResult<IntensityType | null>; value: FieldResult<number | null> } {
  const type = optionalOneOf(INTENSITY_TYPES, rawType);
  const hasValue = text(rawValue) !== "";
  if ("problem" in type) return { type, value: { value: null } };
  if (type.value === null) return hasValue ? { type: { problem: "required" }, value: { value: null } } : { type, value: { value: null } };
  return { type, value: number(rawValue, { ...INTENSITY_SCALES[type.value], required: true }) };
}

function exerciseId(raw: RawField): FieldResult<string> {
  const value = text(raw);
  if (!value) return { problem: "required" };
  return UUID_PATTERN.test(value) ? { value } : { problem: "invalid" };
}

export function parseDayExerciseInput(raw: Raw<DayExerciseInput>): Validated<DayExerciseInput> {
  const { type, value } = intensity(raw.intensityType, raw.intensityValue);
  return collect<DayExerciseInput>({
    exerciseId: exerciseId(raw.exerciseId),
    setsScheme: parseSetsScheme(raw.setsScheme),
    restSeconds: number(raw.restSeconds, { min: 0, max: MAX_REST_SECONDS, pattern: INTEGER_PATTERN, required: false }),
    tempo: optionalText(raw.tempo),
    intensityType: type,
    intensityValue: value,
    goalTag: optionalOneOf(GOAL_TAGS, raw.goalTag),
    supersetGroup: optionalText(raw.supersetGroup),
    requiresReview: { value: checked(raw.requiresReview) },
    notesMd: optionalText(raw.notesMd),
  });
}
