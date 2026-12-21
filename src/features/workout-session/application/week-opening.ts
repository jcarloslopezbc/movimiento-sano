import type { Position } from "../domain/today";
import type { WorkoutRepository } from "./ports";

// Whether the week she would move to is published (odd/tasks/e27-strength-launch.md S6): the "next
// week" screen shows "La semana N se abre pronto." instead of the button when it is not. The database
// refuses the move too (`advance_week`); this only words it. N is the week in the block.
export async function readWeekOpening(
  repository: Pick<WorkoutRepository, "activeEnrollment" | "weekPublished">,
  request: { userId: string; today: string; to: Position },
): Promise<{ open: true } | { open: false; weekInBlock: number }> {
  const enrollment = await repository.activeEnrollment(request.userId, request.today);
  if (!enrollment) return { open: true };
  const open = await repository.weekPublished(enrollment.programId, request.to.blockPosition, request.to.weekInBlock);
  return open ? { open: true } : { open: false, weekInBlock: request.to.weekInBlock };
}
