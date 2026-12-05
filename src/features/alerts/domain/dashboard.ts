import type { AlertKind } from "./alerts";

// Coach dashboard numbers (odd/tasks/e7-check-ins.md S5).

// Mean of the adherences students have today; students without prescribed days have none and
// stay out of it. Null when there is nobody to average.
export function averageAdherence(percents: ReadonlyArray<number | null>): number | null {
  const known = percents.filter((percent): percent is number => percent !== null);
  if (known.length === 0) return null;
  return Math.round(known.reduce((sum, percent) => sum + percent, 0) / known.length);
}

export type StatusTone = "danger" | "warning" | "muted" | "success";

// The "Estado" cell of the recent students table: the most pressing open alert of the student.
export function studentAlertStatus(kinds: AlertKind[]): { label: string; tone: StatusTone } {
  if (kinds.includes("pain_reported")) return { label: "Alerta dolor", tone: "danger" };
  if (kinds.includes("high_fatigue_streak")) return { label: "Fatiga alta", tone: "warning" };
  if (kinds.includes("inactive")) return { label: "Inactiva", tone: "muted" };
  return { label: "Sin alertas", tone: "success" };
}
