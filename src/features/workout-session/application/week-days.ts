import { type Position, routineWeek } from "../domain/today";
import type { WorkoutRepository } from "./ports";

// The days of her routine week across every version of the block (video and machines: a day done in
// either counts, odd/tasks/e14-wix-parity.md S1) and the ones she completed. Shared by the check-in
// ("la pantalla Hoy lo pide al completar la semana") and the next-week button
// (odd/tasks/e21-week-by-completion.md S3, S5), so both count the same days.
export async function weekDays(
  repository: Pick<WorkoutRepository, "profile" | "block" | "routinesForBlock" | "days" | "completedDays">,
  request: { userId: string; programId: string; enrollmentId: string; position: Position },
): Promise<{ dayIndexes: number[]; completed: number[] }> {
  const profile = await repository.profile(request.userId);
  const block = profile ? await repository.block(request.programId, request.position.blockPosition) : null;
  const routines = block && profile ? await repository.routinesForBlock(block.id, profile.level) : [];
  const weeks = await Promise.all(routines.map((routine) => repository.days(routine.templateId, routineWeek(routine.weekOffset, request.position.weekInBlock))));
  const dayIndexes = [...new Set(weeks.flat().map((day) => day.dayIndex))].sort((a, b) => a - b);
  const completed = dayIndexes.length > 0 ? await repository.completedDays(request.enrollmentId, request.position.blockPosition, request.position.weekInBlock) : [];
  return { dayIndexes, completed };
}
