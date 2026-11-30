// Program content edited in the CMS (docs/technical-spec.md §4.1, §7). Pure validation, no I/O.
// Enums mirror supabase/migrations/*_content_and_enrollments.sql.

export const PROGRAM_KINDS = ["annual_guide", "core_sano", "mujer_fuerte"] as const;
export type ProgramKind = (typeof PROGRAM_KINDS)[number];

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

export const BLOCKS_PER_PROGRAM = 12;
export const WEEKS_PER_BLOCK = 4;

export type FieldProblem = "required" | "invalid" | "out_of_range";
export type Validated<T> =
  | { ok: true; value: T }
  | { ok: false; errors: Partial<Record<keyof T, FieldProblem>> };

type RawField = string | boolean | null | undefined;
type Raw<T> = Partial<Record<keyof T, RawField>>;

export type ProgramInput = {
  slug: string;
  title: string;
  kind: ProgramKind;
  durationWeeks: number;
  isPublished: boolean;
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
  progressionRule: ProgressionRule;
};

export type WeekInput = {
  position: number;
  focusMd: string | null;
};

export type Program = ProgramInput & { id: string };
export type Block = BlockInput & { id: string; programId: string };
export type Week = WeekInput & { id: string; blockId: string };
export type ProgramOutline = Program & { blocks: Array<Block & { weeks: Week[] }> };

// Each field parser returns the value or the problem; `collect` keeps every problem at once.
type FieldResult<V> = { value: V } | { problem: FieldProblem };

const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const INTEGER_PATTERN = /^-?\d+$/;
const ONE_DECIMAL_PATTERN = /^\d+(\.\d)?$/;
// Largest value of a Postgres `integer` column.
const MAX_INTEGER = 2_147_483_647;

function text(raw: RawField): string {
  return typeof raw === "string" ? raw.trim() : "";
}

function requiredText(raw: RawField): FieldResult<string> {
  const value = text(raw);
  return value ? { value } : { problem: "required" };
}

function optionalText(raw: RawField): FieldResult<string | null> {
  return { value: text(raw) || null };
}

function oneOf<V extends string>(options: readonly V[], raw: RawField): FieldResult<V> {
  const value = text(raw);
  if (!value) return { problem: "required" };
  const match = options.find((option) => option === value);
  return match ? { value: match } : { problem: "invalid" };
}

function number(
  raw: RawField,
  { min, max, pattern, required }: { min: number; max: number; pattern: RegExp; required: boolean },
): FieldResult<number | null> {
  const value = text(raw);
  if (!value) return required ? { problem: "required" } : { value: null };
  if (!pattern.test(value)) return { problem: "invalid" };
  const parsed = Number(value);
  return parsed < min || parsed > max ? { problem: "out_of_range" } : { value: parsed };
}

function integer(raw: RawField, min: number, max: number): FieldResult<number> {
  return number(raw, { min, max, pattern: INTEGER_PATTERN, required: true }) as FieldResult<number>;
}

function checked(raw: RawField): boolean {
  return raw === true || raw === "on" || raw === "true";
}

function collect<T>(fields: { [K in keyof T]: FieldResult<T[K]> }): Validated<T> {
  const errors: Partial<Record<keyof T, FieldProblem>> = {};
  const value = {} as T;
  for (const key of Object.keys(fields) as Array<keyof T>) {
    const field = fields[key];
    if ("problem" in field) errors[key] = field.problem;
    else value[key] = field.value;
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value };
}

export function parseProgramInput(raw: Raw<ProgramInput>): Validated<ProgramInput> {
  const slug = text(raw.slug).toLowerCase();
  return collect<ProgramInput>({
    slug: !slug ? { problem: "required" } : SLUG_PATTERN.test(slug) ? { value: slug } : { problem: "invalid" },
    title: requiredText(raw.title),
    kind: oneOf(PROGRAM_KINDS, raw.kind),
    durationWeeks: integer(raw.durationWeeks, 1, MAX_INTEGER),
    isPublished: { value: checked(raw.isPublished) },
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
    position: integer(raw.position, 1, BLOCKS_PER_PROGRAM),
    title: requiredText(raw.title),
    quote: optionalText(raw.quote),
    goalMd: optionalText(raw.goalMd),
    guidelinesMd: optionalText(raw.guidelinesMd),
    rpeMin,
    rpeMax,
    rirTarget: number(raw.rirTarget, { min: 0, max: 10, pattern: INTEGER_PATTERN, required: false }),
    progressionRule: oneOf(PROGRESSION_RULES, raw.progressionRule),
  });
}

export function parseWeekInput(raw: Raw<WeekInput>): Validated<WeekInput> {
  return collect<WeekInput>({
    position: integer(raw.position, 1, WEEKS_PER_BLOCK),
    focusMd: optionalText(raw.focusMd),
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
