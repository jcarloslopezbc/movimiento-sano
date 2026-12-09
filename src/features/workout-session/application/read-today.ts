import { suggestProgression } from "@/features/progression/domain/progression";

import { currentPosition, nextDayIndex, routineWeek } from "../domain/today";
import type { DaySummary, Environment, RoutineVersion, Today } from "../domain/workout";
import type { WorkoutRepository } from "./ports";

// S1, S2: her routines (her level; one per environment) for today's block and week, and the day she asked
// for (`dayIndex`) or the next one to do (days with a completed session are skipped). The day opens in
// the version she switched to (`environment`), else her onboarding environment, else the only version
// that has the day (odd/tasks/e14-wix-parity.md S1). Plus what she
// logged in the day's open session and her latest values per exercise as prefill (S3), and the progression suggestion per exercise (E6 S1, S5).
export async function readToday(
  repository: WorkoutRepository,
  request: { userId: string; today: string; dayIndex?: number | null; environment?: Environment | null },
): Promise<Today> {
  const enrollment = await repository.activeEnrollment(request.userId, request.today);
  if (!enrollment) return { status: "no_enrollment" };
  const position = currentPosition(enrollment, request.today);
  if (!position) return { status: "not_started", programTitle: enrollment.programTitle, startsOn: enrollment.startsOn };
  const profile = await repository.profile(request.userId);
  if (!profile) return { status: "no_onboarding" };

  const block = await repository.block(enrollment.programId, position.blockPosition);
  const found = block ? await repository.routinesForBlock(block.id, profile.level) : [];
  const notReady = { status: "no_routine", programTitle: enrollment.programTitle, blockPosition: position.blockPosition, blockTitle: block?.title ?? null } as const;
  if (!block || found.length === 0) return notReady;

  // Her onboarding environment first: it opens by default and leads the switch.
  const routines = [...found].sort((a, b) => Number(b.environment === profile.environment) - Number(a.environment === profile.environment));
  const weeks: { routine: RoutineVersion; days: DaySummary[] }[] = await Promise.all(
    routines.map(async (routine) => ({ routine, days: await repository.days(routine.templateId, routineWeek(routine.weekOffset, position.weekInBlock)) })),
  );
  const dayIndexes = [...new Set(weeks.flatMap((week) => week.days.map((day) => day.dayIndex)))].sort((a, b) => a - b);
  const completedDays = await repository.completedDays(enrollment.id, position.blockPosition, position.weekInBlock);
  const next = nextDayIndex(dayIndexes, completedDays);
  if (next === null) return notReady;
  const dayIndex = request.dayIndex && dayIndexes.includes(request.dayIndex) ? request.dayIndex : next;
  const having = weeks.filter((week) => week.days.some((day) => day.dayIndex === dayIndex));
  const shown = having.find((week) => week.routine.environment === request.environment) ?? having[0]!;
  const routine = shown.routine;
  const day = shown.days.find((candidate) => candidate.dayIndex === dayIndex)!;
  const days = dayIndexes.map((index) => (index === dayIndex ? day : weeks.flatMap((week) => week.days).find((candidate) => candidate.dayIndex === index)!));

  const key = { enrollmentId: enrollment.id, dayId: day.id, blockPosition: position.blockPosition, week: position.weekInBlock };
  const session = await repository.openSession(key);
  const diary = completedDays.includes(day.dayIndex) ? await repository.sessionDiary({ enrollmentId: enrollment.id, blockPosition: position.blockPosition, week: position.weekInBlock, dayIndex: day.dayIndex }) : null;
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
    environment: routine.environment,
    versions: having.map((week) => week.routine.environment),
    days,
    nextDayIndex: next,
    completedDays,
    day,
    session,
    diary,
    exercises: exercises.map((exercise) => ({
      ...exercise,
      loggedSets: loggedSets.filter((set) => set.dayExerciseId === exercise.id),
      prefill: prefill[exercise.exerciseId] ?? null,
      suggestion: rule
        ? suggestProgression({
            block: { position: position.blockPosition, ...rule },
            blockCount: enrollment.blockCount,
            weekInBlock: position.weekInBlock,
            setsScheme: exercise.setsScheme,
            history: history[exercise.exerciseId] ?? [],
            latestFatigue,
          })
        : null,
    })),
  };
}
