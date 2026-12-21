import { habitWeek, type HabitDay, isOpenDay } from "../domain/habits";
import type { HabitRepository } from "./ports";

// odd/tasks/e14-wix-parity.md S4: her habits of this week and the days she checked each one.

export type HabitWeek = { days: HabitDay[]; habits: { id: string; title: string; checked: string[] }[]; readOnly: boolean };

export async function readHabitWeek(repository: HabitRepository, request: { userId: string; today: string }): Promise<HabitWeek> {
  const days = habitWeek(request.today);
  const [habits, checks, canLog] = await Promise.all([
    repository.activeHabits(),
    repository.checks(request.userId, days[0]!.date, days[6]!.date),
    repository.canLog(request.userId),
  ]);
  return {
    days,
    readOnly: !canLog,
    habits: habits.map((habit) => ({
      ...habit,
      checked: checks.filter((check) => check.habitId === habit.id).map((check) => check.day).sort(),
    })),
  };
}

export type ToggleHabitResult = { status: "saved" } | { status: "closed" } | { status: "unavailable" };

export async function toggleHabit(
  repository: HabitRepository,
  request: { userId: string; today: string; habitId: string; day: string; checked: boolean },
): Promise<ToggleHabitResult> {
  if (!isOpenDay(request.day, request.today)) return { status: "closed" };
  try {
    if (request.checked) await repository.check(request.userId, request.habitId, request.day);
    else await repository.uncheck(request.userId, request.habitId, request.day);
    return { status: "saved" };
  } catch {
    return { status: "unavailable" };
  }
}
