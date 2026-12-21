import { adherence, completedCount, prescribedDaysAcross } from "../domain/adherence";
import { blockMap, type BlockMapEntry } from "../domain/block-map";
import { type ExerciseSeries, personalRecords, type PersonalRecord, weeklyTopWeights } from "../domain/records";
import type { Adherence } from "../domain/adherence";
import type { BlockRoutine, ProgressRepository } from "./ports";

export type Progress =
  | { status: "no_enrollment" }
  | { status: "not_started"; programTitle: string; startsOn: string }
  | {
      status: "ready";
      programTitle: string;
      blockPosition: number;
      blockTitle: string | null;
      weekInBlock: number;
      weeksPerBlock: number;
      adherence: Adherence;
      blocks: BlockMapEntry[];
      records: { records: PersonalRecord[]; setInCurrentBlock: number };
      weeklyTop: ExerciseSeries[];
    };

// What her progress screen shows (odd/tasks/e8-progress.md S1-S5): the active enrollment is the one of
// the Today screen (same repository rule, same stored position), so both agree on her block and week.
export async function readProgress(repository: ProgressRepository, request: { userId: string; today: string }): Promise<Progress> {
  const enrollment = await repository.activeEnrollment(request.userId, request.today);
  if (!enrollment) {
    const upcoming = await repository.upcomingEnrollment(request.userId, request.today);
    return upcoming ? { status: "not_started", programTitle: upcoming.programTitle, startsOn: upcoming.startsOn } : { status: "no_enrollment" };
  }
  const position = enrollment.position;
  if (!position) return { status: "not_started", programTitle: enrollment.programTitle, startsOn: enrollment.startsOn };

  const profile = await repository.profile(request.userId);
  const [blocks, routines, sessions, sets, unpublished] = await Promise.all([
    repository.blocks(enrollment.programId),
    profile ? repository.routines(enrollment.programId, profile.level) : Promise.resolve([] as BlockRoutine[]),
    repository.completedSessions(enrollment.id),
    repository.weightedSets(enrollment.id),
    repository.unpublishedWeeks(enrollment.programId),
  ]);

  // Days of a week staff have not published are not prescribed to her yet (odd/tasks/e27-strength-launch.md S6).
  const prescribedInWeek = (blockPosition: number, week: number): number =>
    unpublished.some((closed) => closed.blockPosition === blockPosition && closed.week === week)
      ? 0
      : prescribedDaysAcross(routines.filter((routine) => routine.blockPosition === blockPosition), week);
  const prescribedInBlock = (blockPosition: number): number => {
    let total = 0;
    for (let week = 1; week <= enrollment.weeksPerBlock; week++) total += prescribedInWeek(blockPosition, week);
    return total;
  };

  return {
    status: "ready",
    programTitle: enrollment.programTitle,
    blockPosition: position.blockPosition,
    blockTitle: blocks.find((block) => block.position === position.blockPosition)?.title ?? null,
    weekInBlock: position.weekInBlock,
    weeksPerBlock: enrollment.weeksPerBlock,
    adherence: adherence({
      blockPosition: position.blockPosition,
      weekInBlock: position.weekInBlock,
      sessions,
      prescribedInWeek: (week) => prescribedInWeek(position.blockPosition, week),
    }),
    blocks: blockMap({
      position,
      blocks,
      done: (blockPosition) => completedCount(sessions, blockPosition),
      prescribed: prescribedInBlock,
    }),
    records: personalRecords(sets, position.blockPosition),
    weeklyTop: weeklyTopWeights(sets, request.today),
  };
}
