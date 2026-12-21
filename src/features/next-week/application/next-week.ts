import { saveCheckIn } from "@/features/check-ins/application/check-in";
import type { CheckInRepository } from "@/features/check-ins/application/ports";
import type { CheckInErrors, RawCheckIn } from "@/features/check-ins/domain/check-in";
import type { WorkoutRepository } from "@/features/workout-session/application/ports";
import { weekDays } from "@/features/workout-session/application/week-days";
import { missingDays, nextPosition, type Position } from "@/features/workout-session/domain/today";

// The "next week" button (odd/tasks/e21-week-by-completion.md S3-S6): the student moves on when she
// decides, done or not; the days she left undone and her optional reason go to the coach, and the
// week's check-in is asked on the way (skippable). Advancing needs a connection.

export type NextWeekRepository = Pick<
  WorkoutRepository,
  "activeEnrollment" | "profile" | "block" | "routinesForBlock" | "days" | "completedDays" | "purchasedBlocks" | "advanceWeek"
>;

export type NextWeek =
  | { status: "none" }
  // `to` is null after the last week of her last bought block: there is nowhere to go (S4).
  // `finishes`: that week is the end of what she bought in a program sold by progress, so the same step
  // closes it (odd/tasks/e27-strength-launch.md S7).
  | { status: "ready"; from: Position; to: Position | null; missingDays: number[]; finishes?: true };

type Request = { userId: string; today: string };

async function where(repository: NextWeekRepository, request: Request) {
  const enrollment = await repository.activeEnrollment(request.userId, request.today);
  const from = enrollment?.position;
  if (!enrollment || !from) return null;
  const [{ dayIndexes, completed }, purchased] = await Promise.all([
    weekDays(repository, { userId: request.userId, programId: enrollment.programId, enrollmentId: enrollment.id, position: from }),
    repository.purchasedBlocks(enrollment.programId),
  ]);
  const to = nextPosition(from, purchased, enrollment.weeksPerBlock);
  const finishes = to === null && enrollment.byProgress === true && enrollment.finished !== true;
  return { enrollment, from, to, finishes, missingDays: missingDays(dayIndexes, completed) };
}

export async function readNextWeek(repository: NextWeekRepository, request: Request): Promise<NextWeek> {
  const found = await where(repository, request);
  return found
    ? { status: "ready", from: found.from, to: found.to, missingDays: found.missingDays, ...(found.finishes ? { finishes: true as const } : {}) }
    : { status: "none" };
}

export type AdvanceOutcome =
  | { status: "advanced"; to: Position }
  // She completed the last week of what she bought in a program sold by progress: it is read-only now (S7).
  | { status: "finished" }
  // She was no longer on the week she pressed it for (another tab, a double tap): nothing changed.
  | { status: "moved_on" }
  // The last week of her last bought block: she stays (S4).
  | { status: "stayed" }
  | { status: "invalid"; errors: CheckInErrors }
  | { status: "unavailable" }
  | { status: "error" };

// The missing days are counted here, on the server, never taken from the client. The check-in belongs
// to the week she is leaving, so it is saved first; if it cannot be saved she does not move.
export async function advanceToNextWeek(
  dependencies: { weeks: NextWeekRepository; checkIns: CheckInRepository },
  request: Request & { from: Position; reason: string | null; checkIn: RawCheckIn | null },
): Promise<AdvanceOutcome> {
  try {
    const found = await where(dependencies.weeks, request);
    if (!found) return { status: "unavailable" };
    if (found.from.blockPosition !== request.from.blockPosition || found.from.weekInBlock !== request.from.weekInBlock) return { status: "moved_on" };
    if (!found.to && !found.finishes) return { status: "stayed" };

    if (request.checkIn) {
      const saved = await saveCheckIn(dependencies.checkIns, { userId: request.userId, today: request.today, raw: request.checkIn });
      if (saved.status === "invalid") return { status: "invalid", errors: saved.errors };
      if (saved.status !== "saved") return { status: saved.status };
    }

    const reason = request.reason?.trim() || null;
    const moved = await dependencies.weeks.advanceWeek({ programId: found.enrollment.programId, from: found.from, missingDays: found.missingDays, reason });
    // The database closes the enrollment in this same step; there is no week to move to.
    if (!found.to) return { status: "finished" };
    return moved.moved ? { status: "advanced", to: moved.position } : { status: "moved_on" };
  } catch (error) {
    console.error("Could not move her to the next week", error);
    return { status: "error" };
  }
}
