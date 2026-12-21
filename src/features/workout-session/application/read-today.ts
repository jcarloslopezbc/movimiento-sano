import { suggestProgression } from "@/features/progression/domain/progression";

import { finishedProgram } from "../domain/finished";
import { nextDayIndex, routineWeek } from "../domain/today";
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
  // Every read is a round trip to the database: reads that do not depend on each other start
  // together. A read started early but not needed (she has no enrollment) may fail unnoticed, as before.
  const profileRead = settledLater(repository.profile(request.userId));
  const enrollment = await repository.activeEnrollment(request.userId, request.today);
  if (!enrollment) {
    // A purchase that starts later (a pre-sale): she waits, with nothing to train yet.
    const upcoming = await repository.upcomingEnrollment(request.userId, request.today);
    return upcoming ? { status: "not_started", programTitle: upcoming.programTitle, startsOn: upcoming.startsOn } : { status: "no_enrollment" };
  }
  const position = enrollment.position;
  if (!position) return { status: "not_started", programTitle: enrollment.programTitle, startsOn: enrollment.startsOn };
  const completedRead = settledLater(repository.completedDays(enrollment.id, position.blockPosition, position.weekInBlock));
  const openRead = settledLater(repository.weekPublished(enrollment.programId, position.blockPosition, position.weekInBlock));
  const profile = await profileRead;
  if (!profile) return { status: "no_onboarding" };

  const block = await repository.block(enrollment.programId, position.blockPosition);
  const found = block ? await repository.routinesForBlock(block.id, profile.level) : [];
  const notReady = { status: "no_routine", programTitle: enrollment.programTitle, blockPosition: position.blockPosition, blockTitle: block?.title ?? null } as const;
  // Her week is not published (staff have not opened it yet): she is told, not left waiting for a routine (S6).
  const weekSoon = { ...notReady, status: "week_soon", weekInBlock: position.weekInBlock } as const;
  if (block && !(await openRead)) return weekSoon;
  if (!block) return notReady;
  // No routine she can read: every version of her level is unpublished, or there is none yet.
  if (found.length === 0) return (await repository.unpublishedVersions(block.id, profile.level)).length > 0 ? weekSoon : notReady;

  // Her onboarding environment first: it opens by default and leads the switch.
  const routines = [...found].sort((a, b) => Number(b.environment === profile.environment) - Number(a.environment === profile.environment));
  const weeks: { routine: RoutineVersion; days: DaySummary[] }[] = await Promise.all(
    routines.map(async (routine) => ({ routine, days: await repository.days(routine.templateId, routineWeek(routine.weekOffset, position.weekInBlock)) })),
  );
  const dayIndexes = [...new Set(weeks.flatMap((week) => week.days.map((day) => day.dayIndex)))].sort((a, b) => a - b);
  const completedDays = await completedRead;
  const next = nextDayIndex(dayIndexes, completedDays);
  if (next === null) return notReady;
  const dayIndex = request.dayIndex && dayIndexes.includes(request.dayIndex) ? request.dayIndex : next;
  const having = weeks.filter((week) => week.days.some((day) => day.dayIndex === dayIndex));
  const shown = having.find((week) => week.routine.environment === request.environment) ?? having[0]!;
  // Her version is unpublished: the one shown instead is published, and she is told (never a silent fallback).
  const unpublished = found.some((candidate) => candidate.environment === profile.environment) ? [] : await repository.unpublishedVersions(block.id, profile.level);
  const unpublishedVersion = unpublished.includes(profile.environment) ? profile.environment : null;
  const routine = shown.routine;
  const day = shown.days.find((candidate) => candidate.dayIndex === dayIndex)!;
  const days = dayIndexes.map((index) => (index === dayIndex ? day : weeks.flatMap((week) => week.days).find((candidate) => candidate.dayIndex === index)!));

  const key = { enrollmentId: enrollment.id, dayId: day.id, blockPosition: position.blockPosition, week: position.weekInBlock };
  // Her program is finished (odd/tasks/e27-strength-launch.md S7): what she bought tells what she finished.
  const finishedRead = enrollment.finished ? settledLater(repository.purchasedBlocks(enrollment.programId)) : null;
  const [session, diary, exercises] = await Promise.all([
    repository.openSession(key),
    completedDays.includes(day.dayIndex) ? repository.sessionDiary({ enrollmentId: enrollment.id, blockPosition: position.blockPosition, week: position.weekInBlock, dayIndex: day.dayIndex }) : null,
    repository.exercises(day.id),
  ]);
  const exerciseIds = [...new Set(exercises.map((exercise) => exercise.exerciseId))];
  const [loggedSets, prefill, history, latestFatigue, rule] = await Promise.all([
    session ? repository.loggedSets(session.id) : [],
    repository.latestSetValues(exerciseIds, session?.id ?? null),
    repository.recentSessions(exerciseIds),
    repository.latestWeeklyFatigue(enrollment.id),
    repository.blockProgression(block.id),
  ]);

  const purchased = finishedRead ? await finishedRead : [];

  return {
    status: "ready",
    programTitle: enrollment.programTitle,
    blockPosition: position.blockPosition,
    blockTitle: block.title,
    weekInBlock: position.weekInBlock,
    routineTitle: routine.title,
    environment: routine.environment,
    versions: having.map((week) => week.routine.environment),
    ...(unpublishedVersion ? { unpublishedVersion } : {}),
    days,
    nextDayIndex: next,
    completedDays,
    day,
    session,
    diary,
    ...(finishedRead ? { finished: finishedProgram(purchased.length > 0 ? purchased : [position.blockPosition], enrollment.blockCount) } : {}),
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

// A read started before it is awaited: marks its failure as handled so that returning early (without
// awaiting it) raises no unhandled rejection. Awaiting the returned promise still throws the failure.
function settledLater<T>(read: Promise<T>): Promise<T> {
  read.catch(() => undefined);
  return read;
}
