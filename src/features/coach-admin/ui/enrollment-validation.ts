// Pure rules of the manual grant and enrollment forms (odd/tasks/e3-payments.md S5). The database
// checks the same ranges (`enrollments_block_range`, unlock_offset between -11 and 11).

export const ENROLLMENT_STATUSES = ["pending", "active", "paused", "expired", "refunded"] as const;
export type EnrollmentStatus = (typeof ENROLLMENT_STATUSES)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OFFSET_MESSAGE = "Usa un número entero entre -11 y 11.";

type Errors = Record<string, string>;

function parseDate(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : value;
}

function parseInteger(value: string): number | null {
  return /^-?\d+$/.test(value) ? Number(value) : null;
}

// Empty = no override. Returns the offset, or a message.
function parseOffset(raw: string): number | string {
  const text = raw.trim();
  if (text === "") return 0;
  const offset = parseInteger(text);
  return offset === null || offset < -11 || offset > 11 ? OFFSET_MESSAGE : offset;
}

// Empty = no end date.
function parseEnd(raw: string, startsOn: string | null, errors: Errors) {
  const text = raw.trim();
  if (text === "") return null;
  const endsOn = parseDate(text);
  if (endsOn === null) errors.endsOn = "Usa una fecha válida.";
  else if (startsOn !== null && endsOn < startsOn) errors.endsOn = "El fin no puede ser antes del inicio.";
  return endsOn;
}

export type ManualGrantInput = {
  email: string;
  programId: string;
  scope: string;
  blockFrom: string;
  blockTo: string;
  startsOn: string;
  endsOn: string;
  unlockOffset: string;
};
export type ManualGrant = {
  email: string;
  programId: string;
  blockFrom: number | null;
  blockTo: number | null;
  startsOn: string;
  endsOn: string | null;
  unlockOffset: number;
};

export function parseManualGrant(input: ManualGrantInput, today: string): { ok: true; value: ManualGrant } | { ok: false; errors: Errors } {
  const errors: Errors = {};
  const email = input.email.trim().toLowerCase();
  if (!EMAIL.test(email)) errors.email = "Escribe el correo con el que la alumna entra a la app.";
  if (!UUID.test(input.programId)) errors.programId = "Elige un programa de la lista.";

  let blockFrom: number | null = null;
  let blockTo: number | null = null;
  if (input.scope === "range") {
    blockFrom = parseInteger(input.blockFrom.trim());
    blockTo = parseInteger(input.blockTo.trim());
    if (blockFrom === null || blockFrom < 1 || blockFrom > 12) errors.blockFrom = "Elige un bloque del 1 al 12.";
    if (blockTo === null || blockTo < 1 || blockTo > 12) errors.blockTo = "Elige un bloque del 1 al 12.";
    else if (blockFrom !== null && blockTo < blockFrom && !errors.blockFrom) errors.blockTo = "No puede ser antes del bloque inicial.";
  } else if (input.scope !== "whole") {
    errors.scope = "Elige el programa completo o un rango de bloques.";
  }

  const startText = input.startsOn.trim();
  const startsOn = startText === "" ? today : parseDate(startText);
  if (startsOn === null) errors.startsOn = "Usa una fecha válida.";
  const endsOn = parseEnd(input.endsOn, startsOn, errors);
  const unlockOffset = parseOffset(input.unlockOffset);
  if (typeof unlockOffset === "string") errors.unlockOffset = unlockOffset;

  if (Object.keys(errors).length > 0 || startsOn === null || typeof unlockOffset === "string") return { ok: false, errors };
  return { ok: true, value: { email, programId: input.programId, blockFrom, blockTo, startsOn, endsOn, unlockOffset } };
}

export type EnrollmentEditInput = { status: string; endsOn: string; unlockOffset: string };
export type EnrollmentEdit = { status: EnrollmentStatus; endsOn: string | null; unlockOffset: number };

export function parseEnrollmentEdit(input: EnrollmentEditInput, startsOn: string): { ok: true; value: EnrollmentEdit } | { ok: false; errors: Errors } {
  const errors: Errors = {};
  const status = ENROLLMENT_STATUSES.find((candidate) => candidate === input.status);
  if (!status) errors.status = "Elige un estado de la lista.";
  const endsOn = parseEnd(input.endsOn, startsOn, errors);
  const unlockOffset = parseOffset(input.unlockOffset);
  if (typeof unlockOffset === "string") errors.unlockOffset = unlockOffset;
  if (Object.keys(errors).length > 0 || !status || typeof unlockOffset === "string") return { ok: false, errors };
  return { ok: true, value: { status, endsOn, unlockOffset } };
}
