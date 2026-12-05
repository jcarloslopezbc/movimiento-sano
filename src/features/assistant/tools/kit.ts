import type { AssistantTool, JsonSchema, ToolContext, ToolOutcome } from "../application/ports";

// Shared pieces of the assistant tools: strict JSON Schemas, argument parsing and the mapping of
// use case results to tool outcomes. Validation of the content itself stays in the admin use
// cases and domain parsers; here only the shape of the model's arguments is checked.

export type Props = Record<string, JsonSchema>;
export type RawValue = string | boolean | null | undefined;
export type Args = { raw: Record<string, RawValue>; has(key: string): boolean };

export const str = (description: string): JsonSchema => ({ type: "string", description });
export const id = (description: string): JsonSchema => ({ type: "string", description: `${description} (uuid)` });
export const int = (description: string): JsonSchema => ({ type: "integer", description });
export const num = (description: string): JsonSchema => ({ type: "number", description });
export const bool = (description: string): JsonSchema => ({ type: "boolean", description });
export const oneOf = (values: readonly string[], description: string): JsonSchema => ({ type: "string", enum: [...values], description });
export const list = (description: string): JsonSchema => ({ type: "array", items: { type: "string" }, description });

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

export function objectSchema(properties: Props, required: string[] = []): JsonSchema {
  return { type: "object", properties, required, additionalProperties: false };
}

function toRaw(value: unknown): RawValue | { invalid: true } {
  if (value === null || value === undefined) return "";
  if (typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (Array.isArray(value) && value.every((entry) => typeof entry === "string" || typeof entry === "number")) return value.join(", ");
  return { invalid: true };
}

// Checks the arguments against the tool's own schema (object, known keys, required present) and
// converts them to the strings the admin use cases take, as a form would send them.
export function readArgs(input: unknown, schema: JsonSchema): { ok: true; args: Args } | { ok: false; message: string } {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return { ok: false, message: "The arguments must be a JSON object." };
  const properties = schema.properties as Props;
  const given = input as Record<string, unknown>;
  const unknown = Object.keys(given).filter((key) => !(key in properties));
  if (unknown.length > 0) return { ok: false, message: `Unknown arguments: ${unknown.join(", ")}.` };
  const missing = (schema.required as string[]).filter((key) => given[key] === undefined || given[key] === null);
  if (missing.length > 0) return { ok: false, message: `Missing required arguments: ${missing.join(", ")}.` };
  const raw: Record<string, RawValue> = {};
  for (const [key, value] of Object.entries(given)) {
    const converted = toRaw(value);
    if (typeof converted === "object" && converted !== null) return { ok: false, message: `The argument ${key} has an unsupported type.` };
    raw[key] = converted;
  }
  return { ok: true, args: { raw, has: (key) => key in raw } };
}

export const error = (message: string): ToolOutcome => ({ status: "error", message });
export const ok = (data: unknown): ToolOutcome => ({ status: "ok", data });

// Ids the model passes must be uuids, like the ones the admin actions accept.
export function requireIds(args: Args, keys: string[]): string | null {
  const bad = keys.filter((key) => !isUuid(args.raw[key]));
  return bad.length > 0 ? `${bad.join(", ")} must be a valid uuid (ask the list tools for it).` : null;
}

// Explains a use case result that is not a success, so the model can fix its input.
export function failureMessage(result: { status: string; errors?: Partial<Record<string, string>> }): string {
  switch (result.status) {
    case "invalid":
      return `Invalid input: ${Object.entries(result.errors ?? {})
        .map(([field, problem]) => `${field} (${problem})`)
        .join(", ")}.`;
    case "slug_taken":
      return "That slug is already used by another program.";
    case "position_taken":
      return "That position is already taken.";
    case "periods_taken":
      return "The program already has an offer for that number of periods.";
    case "block_taken":
      return "That block is already mapped to this routine.";
    case "not_found":
      return "Not found: it may have been deleted.";
    case "forbidden":
      return "Not allowed.";
    case "in_use":
      return "It is in use and cannot be removed.";
    case "not_configured":
      return "The video library is not configured.";
    case "video_not_found":
      return "That video does not exist in the library.";
    case "not_ready":
      return "That video is still processing.";
    default:
      return "Storage is unavailable right now. Try again later.";
  }
}

type Handler = (args: Args, context: ToolContext) => Promise<ToolOutcome>;

export type ToolSpec = {
  name: string;
  description: string;
  kind: AssistantTool["kind"];
  properties: Props;
  required?: string[];
  run: Handler;
  execute?: Handler;
};

// Wraps a handler: arguments are parsed first and nothing thrown for the model's mistakes or a
// storage failure ever escapes as an exception, only as an error outcome.
export function defineTool(spec: ToolSpec): AssistantTool {
  const parameters = objectSchema(spec.properties, spec.required ?? []);
  const guard = (handler: Handler) => async (input: unknown, context: ToolContext): Promise<ToolOutcome> => {
    const parsed = readArgs(input, parameters);
    if (!parsed.ok) return error(parsed.message);
    try {
      return await handler(parsed.args, context);
    } catch (cause) {
      console.error(`Assistant tool ${spec.name} failed`, cause);
      return error("Storage is unavailable right now. Try again later.");
    }
  };
  return {
    name: spec.name,
    description: spec.description,
    parameters,
    kind: spec.kind,
    run: guard(spec.run),
    ...(spec.execute ? { execute: guard(spec.execute) } : {}),
  };
}

// Saved/not saved of a use case, as an outcome with a short summary.
export function savedOutcome(result: { status: string; id?: string; errors?: Partial<Record<string, string>> }, summary: (id: string) => string): ToolOutcome {
  if (result.status === "saved" && result.id) return ok({ id: result.id, summary: summary(result.id) });
  return error(failureMessage(result));
}
