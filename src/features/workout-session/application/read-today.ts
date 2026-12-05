import { suggestProgression } from "@/features/progression/domain/progression";

import { currentPosition, nextDayIndex, routineWeek } from "../domain/today";
import type { Today } from "../domain/workout";
import type { WorkoutRepository } from "./ports";

// S1, S2: her routine (environment and level) for today's block and week, and the day she asked
// for (`dayIndex`) or the next one to do (days with a completed session are skipped), plus what she
// logged in the day's open session and her latest values per exercise as prefill (S3), and the progression suggestion per exercise (E6 S1, S5).
export async function readToday(
  repository: WorkoutRepository,
  request: { userId: string; today: string; dayIndex?: number | null },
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
  const completedDays = await repository.completedDays(enrollment.id, position.blockPosition, position.weekInBlock);
  const next = nextDayIndex(days.map((day) => day.dayIndex), completedDays);
  const day = days.find((candidate) => candidate.dayIndex === request.dayIndex) ?? days.find((candidate) => candidate.dayIndex === next);
  if (next === null || !day) return notReady;

  const session = await repository.openSession({ enrollmentId: enrollment.id, dayId: day.id, blockPosition: position.blockPosition, week: position.weekInBlock });
  const exercises = await repository.exercises(day.id);
  const exerciseIds = [...new Set(exercises.map((exercise) => exercise.exerciseId))];
  const [loggedSets, prefill, history, latestFatigue, rule] = await Promise.all([
    session ? repository.loggedSets(session.id) : [],
    repository.latestSetValues(exerciseIds, session?.id ?? null),
    repository.recentSessions(exerciseIds),
    repository.latestWeeklyFatigue(enrollment.id),
    repository.blockProgression(block.id),
  ]);

  return {
    status: "ready",
    programTitle: enrollment.programTitle,
    blockPosition: position.blockPosition,
    blockTitle: block.title,
    weekInBlock: position.weekInBlock,
    routineTitle: routine.title,
    days,
    nextDayIndex: next,
    completedDays,
    day,
    session,
    exercises: exercises.map((exercise) => ({
      ...exercise,
      loggedSets: loggedSets.filter((set) => set.dayExerciseId === exercise.id),
      prefill: prefill[exercise.exerciseId] ?? null,
      suggestion: rule
        ? suggestProgression({
            block: { position: position.blockPosition, ...rule },
            weekInBlock: position.weekInBlock,
            setsScheme: exercise.setsScheme,
            history: history[exercise.exerciseId] ?? [],
            latestFatigue,
          })
        : null,
    })),
  };
}
