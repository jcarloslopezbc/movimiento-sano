import type { Environment } from "../domain/workout";

// The Today URL's query values (odd/tasks/e14-wix-parity.md S1): `dia` is the day of the week,
// `modo` the version of the day. Shared by the server page and the offline Today.

// The `modo` query value of each version of a day.
export const MODE_BY_ENVIRONMENT: Record<Environment, string> = { home: "casa", gym: "maquinas" };

export function parseMode(raw: string | string[] | null | undefined): Environment | null {
  const entry = Object.entries(MODE_BY_ENVIRONMENT).find(([, mode]) => mode === raw);
  return entry ? (entry[0] as Environment) : null;
}

export function parseDayIndex(raw: string | string[] | null | undefined): number | null {
  const value = typeof raw === "string" ? Number(raw) : NaN;
  return Number.isInteger(value) && value >= 1 && value <= 5 ? value : null;
}
