// Where a student is in her program (odd/tasks/e21-week-by-completion.md S2): stored per program in the
// database and moved by her "next week" button or the coach, never by the calendar.

export type Position = { blockPosition: number; weekInBlock: number };

const DAYS_PER_WEEK = 7;

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

// Week of the routine the block uses: block weeks 1-4 are routine weeks offset+1..offset+4.
export function routineWeek(weekOffset: number, weekInBlock: number): number {
  return weekOffset + weekInBlock;
}

// The first day of the week she has not completed yet; the last day once all are done.
export function nextDayIndex(dayIndexes: number[], completed: number[]): number | null {
  const ordered = [...dayIndexes].sort((a, b) => a - b);
  if (ordered.length === 0) return null;
  return ordered.find((index) => !completed.includes(index)) ?? ordered[ordered.length - 1]!;
}

// The last day of her program week that holds `today` (odd/tasks/e20-offline-today.md S2): weeks are
// 7-day windows counted from the day she started. Dates are YYYY-MM-DD in Mexico City.
export function programWeekEndsOn(startsOn: string, today: string): string {
  const daysLeft = DAYS_PER_WEEK - 1 - (((daysBetween(startsOn, today) % DAYS_PER_WEEK) + DAYS_PER_WEEK) % DAYS_PER_WEEK);
  return addDays(today, daysLeft);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

// Today's date in Mexico City, like the database's `access_today()`.
export function accessToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
