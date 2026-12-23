// A completed week (odd/tasks/e21-week-by-completion.md S3, push-notifications T7b): every day of
// the week, in any routine version, has a completed session. Pure rule, shared by the Today card
// and the notifications cron sweep, so both count exactly the same days.
export function isWeekDone(days: { dayIndex: number }[], completedDays: number[]): boolean {
  return days.length > 0 && days.every((day) => completedDays.includes(day.dayIndex));
}
