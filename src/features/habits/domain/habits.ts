// Weekly habits (odd/tasks/e14-wix-parity.md S4), after the coach's "bitácora" ("HÁBITOS QUE SUMAN"):
// a grid of habits by day, Monday to Sunday ("L M M J V S D"). Dates are YYYY-MM-DD in Mexico City,
// like the database's `access_today()` and `week_start()`.

export type Habit = { id: string; title: string };
export type HabitCheck = { habitId: string; day: string };
export type HabitDay = { date: string; label: string; open: boolean; today: boolean };

const LABELS = ["L", "M", "M", "J", "V", "S", "D"];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

// Monday of the week of a date.
export function weekStart(date: string): string {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(date, -((weekday + 6) % 7));
}

// A day she may check or uncheck: Monday of this week up to today (the database's `habit_day_open`).
export function isOpenDay(day: string, today: string): boolean {
  return DATE.test(day) && !Number.isNaN(Date.parse(`${day}T00:00:00Z`)) && day >= weekStart(today) && day <= today;
}

export function habitWeek(today: string): HabitDay[] {
  const monday = weekStart(today);
  return LABELS.map((label, index) => {
    const date = addDays(monday, index);
    return { date, label, open: date <= today, today: date === today };
  });
}
