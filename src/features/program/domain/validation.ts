// Field parsers shared by the content inputs. Pure, no I/O.

export type FieldProblem = "required" | "invalid" | "out_of_range";
export type Validated<T> =
  | { ok: true; value: T }
  | { ok: false; errors: Partial<Record<keyof T, FieldProblem>> };

export type RawField = string | boolean | null | undefined;
export type Raw<T> = Partial<Record<keyof T, RawField>>;

// Each field parser returns the value or the problem; `collect` keeps every problem at once.
export type FieldResult<V> = { value: V } | { problem: FieldProblem };

export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const INTEGER_PATTERN = /^-?\d+$/;
export const ONE_DECIMAL_PATTERN = /^\d+(\.\d)?$/;
// Largest value of a Postgres `integer` column.
export const MAX_INTEGER = 2_147_483_647;

export function text(raw: RawField): string {
  return typeof raw === "string" ? raw.trim() : "";
}

export function requiredText(raw: RawField): FieldResult<string> {
  const value = text(raw);
  return value ? { value } : { problem: "required" };
}

export function optionalText(raw: RawField): FieldResult<string | null> {
  return { value: text(raw) || null };
}

export function oneOf<V extends string>(options: readonly V[], raw: RawField): FieldResult<V> {
  const value = text(raw);
  if (!value) return { problem: "required" };
  const match = options.find((option) => option === value);
  return match ? { value: match } : { problem: "invalid" };
}

export function number(
  raw: RawField,
  { min, max, pattern, required }: { min: number; max: number; pattern: RegExp; required: boolean },
): FieldResult<number | null> {
  const value = text(raw);
  if (!value) return required ? { problem: "required" } : { value: null };
  if (!pattern.test(value)) return { problem: "invalid" };
  const parsed = Number(value);
  return parsed < min || parsed > max ? { problem: "out_of_range" } : { value: parsed };
}

export function integer(raw: RawField, min: number, max: number): FieldResult<number> {
  return number(raw, { min, max, pattern: INTEGER_PATTERN, required: true }) as FieldResult<number>;
}

export function checked(raw: RawField): boolean {
  return raw === true || raw === "on" || raw === "true";
}

export function collect<T>(fields: { [K in keyof T]: FieldResult<T[K]> }): Validated<T> {
  const errors: Partial<Record<keyof T, FieldProblem>> = {};
  const value = {} as T;
  for (const key of Object.keys(fields) as Array<keyof T>) {
    const field = fields[key];
    if ("problem" in field) errors[key] = field.problem;
    else value[key] = field.value;
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value };
}
