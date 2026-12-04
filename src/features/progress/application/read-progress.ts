import { adherence, completedCount, prescribedDays } from "../domain/adherence";
import { blockMap, type BlockMapEntry } from "../domain/block-map";
import { currentPosition } from "@/features/workout-session/domain/today";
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
      adherence: Adherence;
      blocks: BlockMapEntry[];
      records: { records: PersonalRecord[]; setInCurrentBlock: number };
      weeklyTop: ExerciseSeries[];
    };

const WEEKS_PER_BLOCK = 4;

// What her progress screen shows (odd/tasks/e8-progress.md S1-S5): the active enrollment is the one of
// the Today screen (same repository rule, same clock), so both agree on her block and week.
export async function readProgress(repository: ProgressRepository, request: { userId: string; today: string }): Promise<Progress> {
  const enrollment = await repository.activeEnrollment(request.userId, request.today);
  if (!enrollment) return { status: "no_enrollment" };
  const position = currentPosition(enrollment, request.today);
  if (!position) return { status: "not_started", programTitle: enrollment.programTitle, startsOn: enrollment.startsOn };

  const profile = await repository.profile(request.userId);
  const [blocks, routines, sessions, sets] = await Promise.all([
    repository.blocks(enrollment.programId),
    profile ? repository.routines(enrollment.programId, profile) : Promise.resolve([] as BlockRoutine[]),
    repository.completedSessions(enrollment.id),
    repository.weightedSets(enrollment.id),
  ]);

  const routineOf = new Map(routines.map((routine) => [routine.blockPosition, routine]));
  const prescribedInWeek = (blockPosition: number, week: number): number => {
    const routine = routineOf.get(blockPosition);
    return routine ? prescribedDays(routine.days, routine.weekOffset, week) : 0;
  };
  const prescribedInBlock = (blockPosition: number): number => {
    let total = 0;
    for (let week = 1; week <= WEEKS_PER_BLOCK; week++) total += prescribedInWeek(blockPosition, week);
    return total;
  };

  return {
    status: "ready",
    programTitle: enrollment.programTitle,
    blockPosition: position.blockPosition,
    blockTitle: blocks.find((block) => block.position === position.blockPosition)?.title ?? null,
    weekInBlock: position.weekInBlock,
    adherence: adherence({
      blockPosition: position.blockPosition,
      weekInBlock: position.weekInBlock,
      sessions,
      prescribedInWeek: (week) => prescribedInWeek(position.blockPosition, week),
    }),
    blocks: blockMap({
      clock: enrollment,
      today: request.today,
      blocks,
      done: (blockPosition) => completedCount(sessions, blockPosition),
      prescribed: prescribedInBlock,
    }),
    records: personalRecords(sets, position.blockPosition),
    weeklyTop: weeklyTopWeights(sets, request.today),
  };
}
