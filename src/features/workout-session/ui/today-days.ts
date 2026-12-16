import type { Environment } from "../domain/workout";
import { parseDayIndex, parseMode } from "./modes";

// Choosing the day of Today's week on the phone (odd/tasks/e22-instant-day-switch.md S3): the URL's
// `dia` and `modo` name it, as for the server page.

type Query = { dia: string | null; modo: string | null };
type WeekDay = { day: { dayIndex: number }; environment: Environment };

// The week's day the URL names, in the version it names; null when the week does not have it (another
// version, or not a day of the week): then the server shows it.
export function dayInWeek<T extends WeekDay>(week: readonly T[], query: Query): T | null {
  const dayIndex = parseDayIndex(query.dia);
  const environment = parseMode(query.modo);
  return week.find((day) => day.day.dayIndex === dayIndex && (environment === null || day.environment === environment)) ?? null;
}

// The day Today shows: the URL's, else the one the server rendered.
export function shownDay<T extends WeekDay>(week: readonly T[], rendered: T, query: Query): T {
  return dayInWeek(week, query) ?? rendered;
}
