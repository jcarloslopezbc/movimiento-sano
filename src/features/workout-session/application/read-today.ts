import { currentPosition, nextDayIndex, routineWeek } from "../domain/today";
import type { Today } from "../domain/workout";
import type { WorkoutRepository } from "./ports";

// S1, S2: her routine (environment and level) for today's block and week, and the day she asked
// for (`dayIndex`) or the next one to do. Completed sessions arrive with set logging (T2).
export async function readToday(
  repository: WorkoutRepository,
  request: { userId: string; today: string; dayIndex?: number | null; completedDays?: number[] },
): Promise<Today> {
  const enrollment = await repository.activeEnrollment(request.userId, request.today);
  if (!enrollment) return { status: "no_enrollment" };
  const position = currentPosition(enrollment, request.today);
  if (!position) return { status: "not_started", programTitle: enrollment.programTitle, startsOn: enrollment.startsOn };
  const profile = await repository.profile(request.userId);
  if (!profile) return { status: "no_onboarding" };

  const block = await repository.block(enrollment.programId, position.blockPosition);
  const routine = block ? await repository.routineForBlock(block.id, profile) : null;
  const notReady = { status: "no_routine", programTitle: enrollment.programTitle, blockPosition: position.blockPosition, blockTitle: block?.title ?? null } as const;
  if (!block || !routine) return notReady;

  const days = await repository.days(routine.templateId, routineWeek(routine.weekOffset, position.weekInBlock));
  const next = nextDayIndex(days.map((day) => day.dayIndex), request.completedDays ?? []);
  const day = days.find((candidate) => candidate.dayIndex === request.dayIndex) ?? days.find((candidate) => candidate.dayIndex === next);
  if (next === null || !day) return notReady;

  return {
    status: "ready",
    programTitle: enrollment.programTitle,
    blockPosition: position.blockPosition,
    blockTitle: block.title,
    weekInBlock: position.weekInBlock,
    routineTitle: routine.title,
    days,
    nextDayIndex: next,
    day,
    exercises: await repository.exercises(day.id),
  };
}
