// Pure rules of the dashboard message composer (push-notifications T9b: S3). The database checks
// the same limits (`notification_broadcasts`: title 1..60, body 1..160, url `^/app(/|$)`) and
// resolves the audience (`broadcast_recipients`); this module only keeps bad rows out of the table.

import { cdmxInstant, cdmxLocal, TIME_ZONE } from "@/features/notifications/domain/schedule";

// The audience the composer builds; the same jsonb the cron resolves with `broadcast_recipients`.
export type BroadcastAudience =
  | { kind: "all" }
  | { kind: "program"; program_id: string }
  | { kind: "not_started" }
  | { kind: "finished" }
  | { kind: "inactive"; days: number }
  | { kind: "membership_expiring" }
  | { kind: "student"; user_id: string };

export const BROADCAST_LIMITS = { titleMax: 60, bodyMax: 160, urlMax: 300 } as const;
export const DEFAULT_URL = "/app/avisos";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const URL_PATTERN = /^\/app(\/|$)/;

export function isUuid(value: string): boolean {
  return UUID.test(value);
}

export type BroadcastField = "title" | "body" | "url" | "audience" | "scheduledAt";
export type BroadcastProblem = "required" | "too_long" | "invalid" | "out_of_range" | "past";

export type BroadcastDraft = {
  title: string;
  body: string;
  url: string;
  audience: BroadcastAudience;
};

// Characters like the database `char_length` counts them, not UTF-16 units.
export function textLength(text: string): number {
  return [...text].length;
}

// Reads the audience jsonb back: the same check `broadcast_recipients` applies. null when the row
// carries an audience this composer cannot label (it should not happen; the row is dropped).
export function readAudience(raw: unknown): BroadcastAudience | null {
  const parsed = parseAudience(raw);
  return parsed.ok ? parsed.value : null;
}

// Validates one audience jsonb; the actions use it to name the exact parameter that is missing.
export function parseAudience(
  raw: unknown,
): { ok: true; value: BroadcastAudience } | { ok: false; problem: Extract<BroadcastProblem, "required" | "invalid" | "out_of_range"> } {
  return validateAudience(raw);
}

function validateAudience(
  raw: unknown,
): { ok: true; value: BroadcastAudience } | { ok: false; problem: Extract<BroadcastProblem, "required" | "invalid" | "out_of_range"> } {
  if (typeof raw !== "object" || raw === null) return { ok: false, problem: "invalid" };
  const audience = raw as Record<string, unknown>;
  const text = (key: string): string => {
    const value = audience[key];
    return typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
  };
  switch (audience.kind) {
    case "all":
    case "not_started":
    case "finished":
    case "membership_expiring":
      return { ok: true, value: { kind: audience.kind } };
    case "program": {
      const programId = text("program_id");
      if (programId === "") return { ok: false, problem: "required" };
      if (!UUID.test(programId)) return { ok: false, problem: "invalid" };
      return { ok: true, value: { kind: "program", program_id: programId } };
    }
    case "inactive": {
      const rawDays = text("days");
      if (rawDays === "") return { ok: false, problem: "required" };
      const days = Number(rawDays);
      if (!Number.isInteger(days)) return { ok: false, problem: "invalid" };
      if (days < 1 || days > 365) return { ok: false, problem: "out_of_range" };
      return { ok: true, value: { kind: "inactive", days } };
    }
    case "student": {
      const userId = text("user_id");
      if (userId === "") return { ok: false, problem: "required" };
      if (!UUID.test(userId)) return { ok: false, problem: "invalid" };
      return { ok: true, value: { kind: "student", user_id: userId } };
    }
    default:
      return { ok: false, problem: "invalid" };
  }
}

export function validateBroadcast(input: { title: string; body: string; url: string; audience: unknown }):
  | { ok: true; value: BroadcastDraft }
  | { ok: false; errors: Partial<Record<BroadcastField, BroadcastProblem>> } {
  const errors: Partial<Record<BroadcastField, BroadcastProblem>> = {};
  const title = input.title.trim();
  const body = input.body.trim();
  const url = input.url.trim();
  if (title === "") errors.title = "required";
  else if (textLength(title) > BROADCAST_LIMITS.titleMax) errors.title = "too_long";
  if (body === "") errors.body = "required";
  else if (textLength(body) > BROADCAST_LIMITS.bodyMax) errors.body = "too_long";
  if (url !== "" && !URL_PATTERN.test(url)) errors.url = "invalid";
  else if (textLength(url) > BROADCAST_LIMITS.urlMax) errors.url = "too_long";
  const audience = validateAudience(input.audience);
  if (!audience.ok) errors.audience = audience.problem;
  if (Object.keys(errors).length > 0 || !audience.ok) return { ok: false, errors };
  return { ok: true, value: { title, body, url: url === "" ? DEFAULT_URL : url, audience: audience.value } };
}

// Names the caller already resolved, so the labels say "Programa: Movilidad 40" or the student's
// name instead of an id.
export type AudienceNames = {
  programTitles?: Map<string, string>;
  studentNames?: Map<string, string>;
};

export function audienceLabel(audience: BroadcastAudience, names: AudienceNames = {}): string {
  switch (audience.kind) {
    case "all":
      return "Todas las alumnas";
    case "program": {
      const title = names.programTitles?.get(audience.program_id);
      return title ? `Programa: ${title}` : "Programa";
    }
    case "not_started":
      return "Alumnas que aún no inician";
    case "finished":
      return "Alumnas que terminaron";
    case "inactive":
      return `Sin entrenar hace ${audience.days} ${audience.days === 1 ? "día" : "días"}`;
    case "membership_expiring":
      return "Membresía por vencer";
    case "student": {
      const name = names.studentNames?.get(audience.user_id);
      return name ? `Una alumna: ${name}` : "Una alumna";
    }
  }
}

// A `datetime-local` value ("2027-01-15T09:00") read as Mexico City wall clock: the UTC instant of
// that time. null when the text is not a real wall-clock value (the instant normalizes overflow,
// so the round trip catches 30 de febrero).
export function parseCdmxDatetimeLocal(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number) as [number, number, number, number, number];
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;
  const instant = cdmxInstant(year, month, day, hour, minute);
  const back = cdmxLocal(instant);
  return back.year === year && back.month === month && back.day === day && back.hour === hour && back.minute === minute
    ? instant
    : null;
}

export type ScheduleMode = "now" | "later";

// When the cron should find the row due: "now" is the current instant; "later" must be a real
// Mexico City wall-clock time in the future.
export function validateSchedule(
  mode: ScheduleMode,
  input: string,
  now: Date,
): { ok: true; scheduledAt: Date } | { ok: false; problem: Extract<BroadcastProblem, "required" | "invalid" | "past"> } {
  if (mode === "now") return { ok: true, scheduledAt: now };
  if (input.trim() === "") return { ok: false, problem: "required" };
  const instant = parseCdmxDatetimeLocal(input);
  if (!instant) return { ok: false, problem: "invalid" };
  if (instant.getTime() <= now.getTime()) return { ok: false, problem: "past" };
  return { ok: true, scheduledAt: instant };
}

// Spanish messages per field and problem, in the admin panel tone.
const FIELD_MESSAGES: Record<BroadcastField, Record<BroadcastProblem, string>> = {
  title: {
    required: "Escribe el título.",
    too_long: `El título admite hasta ${BROADCAST_LIMITS.titleMax} caracteres.`,
    invalid: "Revisa el título.",
    out_of_range: "Revisa el título.",
    past: "Revisa el título.",
  },
  body: {
    required: "Escribe el mensaje.",
    too_long: `El mensaje admite hasta ${BROADCAST_LIMITS.bodyMax} caracteres.`,
    invalid: "Revisa el mensaje.",
    out_of_range: "Revisa el mensaje.",
    past: "Revisa el mensaje.",
  },
  url: {
    required: "Revisa el enlace.",
    too_long: "El enlace es demasiado largo.",
    invalid: "Escribe una ruta que empiece con /app (por ejemplo /app/avisos).",
    out_of_range: "Revisa el enlace.",
    past: "Revisa el enlace.",
  },
  audience: {
    required: "Completa los datos de la audiencia.",
    too_long: "Revisa la audiencia.",
    invalid: "Elige para quién va el mensaje.",
    out_of_range: `Elige de 1 a 365 días.`,
    past: "Revisa la audiencia.",
  },
  scheduledAt: {
    required: "Elige cuándo se envía.",
    too_long: "Revisa la fecha.",
    invalid: "Usa una fecha y hora reales.",
    out_of_range: "Revisa la fecha.",
    past: "Elige una fecha y hora en el futuro.",
  },
};

export function broadcastFieldMessage(field: BroadcastField, problem: BroadcastProblem): string {
  return FIELD_MESSAGES[field][problem];
}

// The Spanish message for an audience parameter: the kind decides which input failed.
export function audienceParamMessage(kind: string, problem: BroadcastProblem): string {
  if (problem === "out_of_range") return broadcastFieldMessage("audience", problem);
  if (kind === "program" && problem === "required") return AUDIENCE_PARAM_MESSAGES.programRequired;
  if (kind === "program") return "Elige un programa de la lista.";
  if (kind === "inactive" && problem === "required") return "Escribe cuántos días.";
  if (kind === "inactive") return "Usa un número entero.";
  if (kind === "student" && problem === "required") return AUDIENCE_PARAM_MESSAGES.studentEmailRequired;
  if (kind === "student") return "Elige una alumna de la lista.";
  return "Elige para quién va el mensaje.";
}

// The messages the composer and the actions say for an audience parameter that is missing or wrong.
export const AUDIENCE_PARAM_MESSAGES = {
  programRequired: "Elige el programa.",
  studentEmailRequired: "Escribe el correo de la alumna.",
  studentNotFound: "No encontramos una alumna con ese correo.",
} as const;

const DATE = new Intl.DateTimeFormat("es-MX", { timeZone: TIME_ZONE, day: "numeric", month: "long", year: "numeric" });
const TIME = new Intl.DateTimeFormat("es-MX", { timeZone: TIME_ZONE, hour: "numeric", minute: "2-digit", hour12: true });

// "15 de enero de 2027, 9:00 a. m." — the Mexico City wall clock of an instant or ISO string.
export function formatBroadcastDate(value: Date | string): string {
  const at = typeof value === "string" ? new Date(value) : value;
  return `${DATE.format(at)}, ${TIME.format(at)}`;
}
