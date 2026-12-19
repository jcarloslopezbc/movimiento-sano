// Adherence of the current block (odd/tasks/e8-progress.md S1): sessions completed over the days her
// routine prescribes in the weeks already elapsed (the current week included).

export type CompletedSession = { blockPosition: number; week: number; dayIndex: number };

// A routine day applies to routine weeks `weekFrom..weekTo` (as `workout_days` stores it).
export type RoutineDay = { weekFrom: number; weekTo: number; dayIndex: number };

// Days prescribed in a block week: block weeks are routine weeks `weekOffset + 1..`.
export function prescribedDays(days: RoutineDay[], weekOffset: number, weekInBlock: number): number {
  const routineWeek = weekOffset + weekInBlock;
  return days.filter((day) => day.weekFrom <= routineWeek && routineWeek <= day.weekTo).length;
}

// Days prescribed in a block week across the versions of the block (video and machines, each with its
// own week offset): a day index either version prescribes counts once (odd/tasks/e14-wix-parity.md S1).
export function prescribedDaysAcross(routines: { weekOffset: number; days: RoutineDay[] }[], weekInBlock: number): number {
  const indexes = new Set<number>();
  for (const routine of routines) {
    const routineWeek = routine.weekOffset + weekInBlock;
    for (const day of routine.days) if (day.weekFrom <= routineWeek && routineWeek <= day.weekTo) indexes.add(day.dayIndex);
  }
  return indexes.size;
}

// Sessions completed in a block (every week of it, 4 or 8, unless limited to a week), once per (block, week, day), like `completedDays`.
export function completedCount(sessions: CompletedSession[], blockPosition: number, throughWeek: number = Number.POSITIVE_INFINITY): number {
  const keys = new Set<string>();
  for (const session of sessions) {
    if (session.blockPosition === blockPosition && session.week <= throughWeek) keys.add(`${session.week}:${session.dayIndex}`);
  }
  return keys.size;
}

export type Adherence = { completed: number; prescribed: number; percent: number | null };

export function adherence(input: {
  blockPosition: number;
  weekInBlock: number;
  sessions: CompletedSession[];
  prescribedInWeek: (weekInBlock: number) => number;
}): Adherence {
  let prescribed = 0;
  for (let week = 1; week <= input.weekInBlock; week++) prescribed += input.prescribedInWeek(week);
  const completed = completedCount(input.sessions, input.blockPosition, input.weekInBlock);
  return { completed, prescribed, percent: prescribed === 0 ? null : Math.round((completed / prescribed) * 100) };
}
