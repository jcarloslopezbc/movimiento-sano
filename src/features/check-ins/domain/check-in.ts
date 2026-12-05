// The weekly check-in and the monthly close (odd/tasks/e7-check-ins.md S3, docs/technical-spec.md §5.6).
// Fatigue, progress and pain are required; the zones are required when there was pain. The zones
// are the Stitch list and also the library's zones. Pure rules, no I/O.

import { daysBetween } from "@/features/progress/domain/dates";

export const PAIN_ZONES = ["Lumbar", "Rodilla", "Cadera", "Suelo pélvico", "Hombro", "Tobillo", "Cuello", "Muñeca"] as const;

export type CheckInScope = "week" | "month";

export type CheckInInput = { fatigue: number; progressed: boolean; pain: boolean; painZones: string[]; notes: string | null };

export type RawCheckIn = { fatigue?: unknown; progressed?: unknown; pain?: unknown; painZones?: unknown; notes?: unknown };
export type CheckInErrors = Partial<Record<"fatigue" | "progressed" | "pain" | "painZones" | "notes", string>>;
export type ParsedCheckIn = { ok: true; value: CheckInInput } | { ok: false; errors: CheckInErrors };

const MAX_NOTES = 2000;
const WEEKS_PER_BLOCK = 4;
const DAYS_PER_BLOCK = 28;
const DAYS_PER_WEEK = 7;

function yesNo(raw: unknown): boolean | null {
  return raw === "yes" ? true : raw === "no" ? false : null;
}

export function parseCheckIn(raw: RawCheckIn): ParsedCheckIn {
  const errors: CheckInErrors = {};

  const fatigue = typeof raw.fatigue === "string" && /^\d{1,2}$/.test(raw.fatigue) ? Number(raw.fatigue) : NaN;
  if (!(fatigue >= 1 && fatigue <= 10)) errors.fatigue = "Elige tu nivel de fatiga del 1 al 10.";

  const progressed = yesNo(raw.progressed);
  if (progressed === null) errors.progressed = "Cuéntanos si sentiste progreso.";

  const pain = yesNo(raw.pain);
  if (pain === null) errors.pain = "Cuéntanos si tuviste dolor.";

  const reported = Array.isArray(raw.painZones) ? raw.painZones : [];
  let painZones: string[] = [];
  if (pain) {
    if (reported.some((zone) => !(PAIN_ZONES as readonly unknown[]).includes(zone))) errors.painZones = "Elige zonas de la lista.";
    else {
      painZones = PAIN_ZONES.filter((zone) => reported.includes(zone));
      if (painZones.length === 0) errors.painZones = "Elige al menos una zona con dolor.";
    }
  }

  const notes = typeof raw.notes === "string" ? raw.notes.trim() : "";
  if (notes.length > MAX_NOTES) errors.notes = `Las notas admiten hasta ${MAX_NOTES} caracteres.`;

  if (Object.keys(errors).length > 0 || fatigue !== fatigue || progressed === null || pain === null) return { ok: false, errors };
  return { ok: true, value: { fatigue, progressed, pain, painZones, notes: notes || null } };
}

// The weekly check-in is always asked; at the end of week 4 the same answers also close the month.
// (The weekly row keeps feeding the fatigue streak alert, the monthly one marks the close.)
export function scopesFor(weekInBlock: number): CheckInScope[] {
  return weekInBlock >= WEEKS_PER_BLOCK ? ["week", "month"] : ["week"];
}

// Today asks for it when she completed the week's sessions or the week's last day came, unless she
// already answered this week.
export function shouldPrompt(state: { weekCompleted: boolean; lastDayOfWeek: boolean; answered: boolean }): boolean {
  return !state.answered && (state.weekCompleted || state.lastDayOfWeek);
}

// The seventh day of a week of the 28-day block counted from the enrollment start.
export function isLastDayOfBlockWeek(startsOn: string, today: string): boolean {
  const days = daysBetween(startsOn, today);
  return days >= 0 && ((days % DAYS_PER_BLOCK) % DAYS_PER_WEEK) === DAYS_PER_WEEK - 1;
}

function normalize(zone: string): string {
  return zone.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
}

// The first library item (in library order) whose zones include one she reported. Library zones
// are typed by the coach, so case and accents are ignored.
export function suggestVideo<T extends { bodyZones: string[] }>(painZones: string[], items: T[]): T | null {
  const wanted = new Set(painZones.map(normalize));
  return items.find((item) => item.bodyZones.some((zone) => wanted.has(normalize(zone)))) ?? null;
}
