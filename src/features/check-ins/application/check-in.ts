import { currentPosition, routineWeek } from "@/features/workout-session/domain/today";
import type { Video } from "@/features/workout-session/domain/workout";

import { type CheckInErrors, type CheckInInput, type CheckInScope, isLastDayOfBlockWeek, parseCheckIn, type RawCheckIn, scopesFor, shouldPrompt, suggestVideo } from "../domain/check-in";
import type { CheckInRepository } from "./ports";

export type CheckInState =
  | { status: "none" }
  | {
      status: "ready";
      blockPosition: number;
      week: number;
      scopes: CheckInScope[];
      // Today asks for it (S3); false once she answered this week.
      prompt: boolean;
      existing: CheckInInput | null;
      // The library video for the zones she reported, when she reported pain.
      suggested: Video | null;
    };

// Where she is (the Today screen's enrollment and clock) and what the check-in of this week needs.
async function position(repository: CheckInRepository, request: { userId: string; today: string }) {
  const enrollment = await repository.activeEnrollment(request.userId, request.today);
  if (!enrollment) return null;
  const at = currentPosition(enrollment, request.today);
  return at ? { enrollment, at } : null;
}

// Every day of the routine week has a completed session ("la pantalla Hoy lo pide al completar la semana").
async function weekCompleted(repository: CheckInRepository, request: { userId: string; enrollmentId: string; blockPosition: number; weekInBlock: number }, programId: string) {
  const profile = await repository.profile(request.userId);
  if (!profile) return false;
  const block = await repository.block(programId, request.blockPosition);
  // Every version of the block (video and machines): a day done in either counts (odd/tasks/e14-wix-parity.md S1).
  const routines = block ? await repository.routinesForBlock(block.id, profile.level) : [];
  const weeks = await Promise.all(routines.map((routine) => repository.days(routine.templateId, routineWeek(routine.weekOffset, request.weekInBlock))));
  const dayIndexes = new Set(weeks.flat().map((day) => day.dayIndex));
  if (dayIndexes.size === 0) return false;
  const completed = await repository.completedDays(request.enrollmentId, request.blockPosition, request.weekInBlock);
  return [...dayIndexes].every((dayIndex) => completed.includes(dayIndex));
}

export async function readCheckIn(repository: CheckInRepository, request: { userId: string; today: string }): Promise<CheckInState> {
  const found = await position(repository, request);
  if (!found) return { status: "none" };
  const { enrollment, at } = found;
  const key = { enrollmentId: enrollment.id, blockPosition: at.blockPosition, week: at.weekInBlock };
  const existing = await repository.existing(key);
  const completed = await weekCompleted(repository, { userId: request.userId, enrollmentId: enrollment.id, blockPosition: at.blockPosition, weekInBlock: at.weekInBlock }, enrollment.programId);
  const prompt = shouldPrompt({ weekCompleted: completed, lastDayOfWeek: isLastDayOfBlockWeek(enrollment.startsOn, request.today), answered: existing !== null });
  const suggested = existing?.pain ? (suggestVideo(existing.painZones, await repository.libraryItems())?.video ?? null) : null;
  return { status: "ready", blockPosition: at.blockPosition, week: at.weekInBlock, scopes: scopesFor(at.weekInBlock), prompt, existing, suggested };
}

export type SaveOutcome = { status: "saved" } | { status: "invalid"; errors: CheckInErrors } | { status: "unavailable" } | { status: "error" };

// The week is always the one she is in today, never one the client sends.
export async function saveCheckIn(repository: CheckInRepository, request: { userId: string; today: string; raw: RawCheckIn }): Promise<SaveOutcome> {
  const parsed = parseCheckIn(request.raw);
  if (!parsed.ok) return { status: "invalid", errors: parsed.errors };
  const found = await position(repository, request);
  if (!found) return { status: "unavailable" };
  try {
    for (const scope of scopesFor(found.at.weekInBlock)) {
      await repository.save(
        { userId: request.userId, enrollmentId: found.enrollment.id, scope, blockPosition: found.at.blockPosition, week: found.at.weekInBlock },
        parsed.value,
      );
    }
    return { status: "saved" };
  } catch {
    return { status: "error" };
  }
}
