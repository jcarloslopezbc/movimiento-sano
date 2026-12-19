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
import { weeksOfBlock } from "./routine";

export const INTENSITY_TYPES = ["rpe", "rir", "pct_rm"] as const;
export type IntensityType = (typeof INTENSITY_TYPES)[number];

// The sets count per side, per leg or per arm: "10×3 por pierna".
export const PER_SIDE = ["side", "leg", "arm"] as const;
export type PerSide = (typeof PER_SIDE)[number];
const PER_SIDE_TEXT: Record<PerSide, string> = { side: "por lado", leg: "por pierna", arm: "por brazo" };

export const GOAL_TAGS = ["strength", "hypertrophy"] as const;
export type GoalTag = (typeof GOAL_TAGS)[number];

// One group of sets: `count` sets of a target, with an optional load hint ("50%"). The target is a
// number of reps, a rep range (`amountMax`), max reps ("max"), seconds or minutes (spec §1.2, §4.1;
// odd/tasks/e2-routine-standard.md S1).
export const SET_UNITS = ["reps", "seconds", "minutes"] as const;
export type SetUnit = (typeof SET_UNITS)[number];
export type SetGroup = { count: number; unit: SetUnit; amount: number | "max"; amountMax?: number; loadHint?: string };

export type DayExerciseInput = {
  exerciseId: string;
  alternativeExerciseId: string | null;
  setsScheme: SetGroup[];
  restSeconds: number | null;
  restSecondsMax: number | null;
  tempo: string | null;
  intensityType: IntensityType | null;
  intensityValue: number | null;
  intensityValueMax: number | null;
  // An optional second intensity on another scale, shown after the first: "RIR 2 / RPE 7-8".
  secondIntensityType: IntensityType | null;
  secondIntensityValue: number | null;
  secondIntensityValueMax: number | null;
  perSide: PerSide | null;
  goalTag: GoalTag | null;
  supersetGroup: string | null;
  requiresReview: boolean;
  notesMd: string | null;
};

// `position` orders the exercises of one day (1 first).
export type DayExercise = DayExerciseInput & {
  id: string;
  dayId: string;
  position: number;
  exerciseName: string;
  alternativeExerciseName: string | null;
};

const MAX_SETS = 99;
const MAX_REST_SECONDS = 3600;
const MAX_AMOUNT: Record<SetUnit, number> = { reps: 999, seconds: 3600, minutes: 600 };
const UNIT_SUFFIX: Record<SetUnit, string> = { reps: "", seconds: "s", minutes: "min" };
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// "15", "10-15×4", "máx×3", "MÁXIMAS", "20s", "30seg×3", "20-30min", each optionally followed by "@ load hint".
const SET_GROUP_PATTERN =
  /^(?:(\d+)(?:\s*-\s*(\d+))?|(m[aá]x(?:imas?)?))\s*(s|seg|min)?\s*(?:[×xX*]\s*(\d+))?\s*(?:@\s*(\S.*))?$/i;

function unitOf(suffix: string | undefined): SetUnit {
  if (!suffix) return "reps";
  return suffix.toLowerCase() === "min" ? "minutes" : "seconds";
}

function parseSetGroup(term: string): FieldResult<SetGroup> {
  const match = SET_GROUP_PATTERN.exec(term.trim());
  if (!match) return { problem: "invalid" };
  const [, from, to, max, suffix, sets, hint] = match;
  const unit = unitOf(suffix);
  if (max && unit !== "reps") return { problem: "invalid" };
  const count = sets === undefined ? 1 : Number(sets);
  if (count < 1 || count > MAX_SETS) return { problem: "out_of_range" };
  const group: SetGroup = { count, unit, amount: "max" };
  if (!max) {
    const amount = Number(from);
    if (amount < 1 || amount > MAX_AMOUNT[unit]) return { problem: "out_of_range" };
    group.amount = amount;
    if (to !== undefined) {
      const amountMax = Number(to);
      if (amountMax <= amount || amountMax > MAX_AMOUNT[unit]) return { problem: "out_of_range" };
      group.amountMax = amountMax;
    }
  }
  const loadHint = hint?.trim();
  if (loadHint) group.loadHint = loadHint;
  return { value: group };
}

// The guide's notation (spec §1.2): groups joined by "+", each "target×sets" (sets default 1) with
// an optional load hint after "@". Empty means no sets.
export function parseSetsScheme(raw: RawField): FieldResult<SetGroup[]> {
  const value = text(raw);
  if (!value) return { value: [] };
  const groups: SetGroup[] = [];
  for (const term of value.split("+")) {
    const group = parseSetGroup(term);
    if ("problem" in group) return group;
    groups.push(group.value);
  }
  return { value: groups };
}

export function formatSetGroup(group: SetGroup): string {
  const amount = group.amount === "max" ? "máx" : `${group.amount}${group.amountMax ? `-${group.amountMax}` : ""}`;
  return `${amount}${UNIT_SUFFIX[group.unit]}×${group.count}${group.loadHint ? ` @${group.loadHint}` : ""}`;
}

export function formatSetsScheme(groups: readonly SetGroup[]): string {
  return groups.map(formatSetGroup).join(" + ");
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

type Intensity = {
  type: FieldResult<IntensityType | null>;
  value: FieldResult<number | null>;
  max: FieldResult<number | null>;
};

// Type and value go together; an optional range end on the same scale, above the value.
function intensity(rawType: RawField, rawValue: RawField, rawMax: RawField): Intensity {
  const none: FieldResult<null> = { value: null };
  const type = optionalOneOf(INTENSITY_TYPES, rawType);
  const hasValue = text(rawValue) !== "" || text(rawMax) !== "";
  if ("problem" in type) return { type, value: none, max: none };
  if (type.value === null) return { type: hasValue ? { problem: "required" } : type, value: none, max: none };
  const scale = INTENSITY_SCALES[type.value];
  const value = number(rawValue, { ...scale, required: true });
  return { type, value, max: rangeEnd(value, number(rawMax, { ...scale, required: false })) };
}

// A range end needs its start and must be above it.
function rangeEnd(start: FieldResult<number | null>, end: FieldResult<number | null>): FieldResult<number | null> {
  if ("problem" in end || end.value === null || "problem" in start || start.value === null) return end;
  return end.value > start.value ? end : { problem: "out_of_range" };
}

function rest(rawStart: RawField, rawEnd: RawField): { start: FieldResult<number | null>; end: FieldResult<number | null> } {
  const limits = { min: 0, max: MAX_REST_SECONDS, pattern: INTEGER_PATTERN, required: false };
  const start = number(rawStart, limits);
  const end = number(rawEnd, limits);
  if ("value" in start && start.value === null && "value" in end && end.value !== null) return { start: { problem: "required" }, end };
  return { start, end: rangeEnd(start, end) };
}

function exerciseId(raw: RawField): FieldResult<string> {
  const value = text(raw);
  if (!value) return { problem: "required" };
  return UUID_PATTERN.test(value) ? { value } : { problem: "invalid" };
}

function alternativeId(raw: RawField, exercise: RawField): FieldResult<string | null> {
  const value = text(raw);
  if (!value) return { value: null };
  return UUID_PATTERN.test(value) && value !== text(exercise) ? { value } : { problem: "invalid" };
}

// The second intensity needs the first and another scale.
function secondIntensity(first: FieldResult<IntensityType | null>, second: Intensity): { first: FieldResult<IntensityType | null>; second: Intensity } {
  if (!("value" in second.type) || second.type.value === null || !("value" in first)) return { first, second };
  if (first.value === null) return { first: { problem: "required" }, second };
  return first.value === second.type.value ? { first, second: { ...second, type: { problem: "invalid" } } } : { first, second };
}

export function parseDayExerciseInput(raw: Raw<DayExerciseInput>): Validated<DayExerciseInput> {
  const primary = intensity(raw.intensityType, raw.intensityValue, raw.intensityValueMax);
  const { first: type, second } = secondIntensity(
    primary.type,
    intensity(raw.secondIntensityType, raw.secondIntensityValue, raw.secondIntensityValueMax),
  );
  const { value, max } = primary;
  const { start, end } = rest(raw.restSeconds, raw.restSecondsMax);
  return collect<DayExerciseInput>({
    exerciseId: exerciseId(raw.exerciseId),
    alternativeExerciseId: alternativeId(raw.alternativeExerciseId, raw.exerciseId),
    setsScheme: parseSetsScheme(raw.setsScheme),
    restSeconds: start,
    restSecondsMax: end,
    tempo: optionalText(raw.tempo),
    intensityType: type,
    intensityValue: value,
    intensityValueMax: max,
    secondIntensityType: second.type,
    secondIntensityValue: second.value,
    secondIntensityValueMax: second.max,
    perSide: optionalOneOf(PER_SIDE, raw.perSide),
    goalTag: optionalOneOf(GOAL_TAGS, raw.goalTag),
    supersetGroup: optionalText(raw.supersetGroup),
    requiresReview: { value: checked(raw.requiresReview) },
    notesMd: optionalText(raw.notesMd),
  });
}

// The sets as the guide writes them, with their side mark: "10×3 por pierna"; empty without sets.
export function formatPrescribedSets(exercise: Pick<DayExerciseInput, "setsScheme" | "perSide">): string {
  const sets = formatSetsScheme(exercise.setsScheme);
  return sets && exercise.perSide ? `${sets} ${PER_SIDE_TEXT[exercise.perSide]}` : sets;
}

// A block that uses the routine: its place in the program, its routine weeks and its RPE range.
export type BlockRpe = { position: number; weekOffset: number; rpeMin: number | null; rpeMax: number | null };

// The block's RPE range is the month's reference and the exercise's RPE is the prescription
// (odd/tasks/e2-routine-standard.md S5): the blocks using this day whose range does not hold the
// prescription, by position, so the CMS can warn without refusing the save.
// The exercise's intensities, first then second; an exercise saved before the second one existed has none.
export type ExerciseIntensities = Pick<DayExerciseInput, "intensityType" | "intensityValue" | "intensityValueMax"> &
  Partial<Pick<DayExerciseInput, "secondIntensityType" | "secondIntensityValue" | "secondIntensityValueMax">>;

export type IntensityValue = { type: IntensityType; value: number; max: number | null };

export function intensitiesOf(exercise: ExerciseIntensities): IntensityValue[] {
  const slots = [
    { type: exercise.intensityType, value: exercise.intensityValue, max: exercise.intensityValueMax },
    { type: exercise.secondIntensityType ?? null, value: exercise.secondIntensityValue ?? null, max: exercise.secondIntensityValueMax ?? null },
  ];
  return slots.flatMap(({ type, value, max }) => (type === null || value === null ? [] : [{ type, value, max }]));
}

export function blocksOutsideRpe(
  exercise: ExerciseIntensities,
  day: { weekFrom: number; weekTo: number },
  blocks: readonly BlockRpe[],
  weeksPerBlock: number,
): BlockRpe[] {
  const rpe = intensitiesOf(exercise).find((intensity) => intensity.type === "rpe");
  if (!rpe) return [];
  const low = rpe.value;
  const high = rpe.max ?? low;
  return blocks
    .filter((block) => {
      const weeks = weeksOfBlock(block.weekOffset, weeksPerBlock);
      if (weeks.to < day.weekFrom || weeks.from > day.weekTo) return false;
      return (block.rpeMin !== null && low < block.rpeMin) || (block.rpeMax !== null && high > block.rpeMax);
    })
    .sort((a, b) => a.position - b.position);
}
