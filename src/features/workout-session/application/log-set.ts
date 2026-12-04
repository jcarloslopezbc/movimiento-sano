import { currentPosition } from "../domain/today";
import type { OpenSession, SetValues } from "../domain/workout";
import { RefusedWriteError, type SessionKey, type WorkoutRepository } from "./ports";

// S3: logging sets and finishing the session. The session of a day opens with its first set, in
// the block and week she is in now; every write is an upsert on a client id, so a retry never
// duplicates (S5).

const LIMITS = { weightKg: 9999.99, reps: 999, durationS: 86400 } as const;

function inRange(value: number | null, max: number, integer: boolean): boolean {
  return value === null || (Number.isFinite(value) && value >= 0 && value <= max && (!integer || Number.isInteger(value)));
}

// At least one of weight, reps or seconds; RPE is optional, from 1 to 10 in halves.
export function validSetValues(values: SetValues): boolean {
  const { weightKg, reps, durationS, rpe } = values;
  if (weightKg === null && reps === null && durationS === null) return false;
  if (!inRange(weightKg, LIMITS.weightKg, false) || !inRange(reps, LIMITS.reps, true) || !inRange(durationS, LIMITS.durationS, true)) return false;
  return rpe === null || (Number.isFinite(rpe) && rpe >= 1 && rpe <= 10 && Number.isInteger(rpe * 2));
}

type SessionRequest = { userId: string; today: string; dayId: string; sessionClientId: string };

async function ensureSession(repository: WorkoutRepository, request: SessionRequest): Promise<OpenSession | null> {
  const enrollment = await repository.activeEnrollment(request.userId, request.today);
  const position = enrollment ? currentPosition(enrollment, request.today) : null;
  if (!enrollment || !position) return null;
  const key: SessionKey = { enrollmentId: enrollment.id, dayId: request.dayId, blockPosition: position.blockPosition, week: position.weekInBlock };
  const open = await repository.openSession(key);
  if (open) return open;
  try {
    return await repository.createSession({ ...key, userId: request.userId, clientId: request.sessionClientId });
  } catch (error) {
    // Another request may have opened it first (one open session per day).
    const raced = await repository.openSession(key);
    if (raced) return raced;
    throw error;
  }
}

// refused: storage turned the write down for good (constraint, RLS); unavailable: try again later.
export type LogSetResult = { status: "saved" } | { status: "invalid" } | { status: "no_workout" } | { status: "refused" } | { status: "unavailable" };

export async function logSet(
  repository: WorkoutRepository,
  request: SessionRequest & { dayExerciseId: string; setIndex: number; clientId: string; values: SetValues },
): Promise<LogSetResult> {
  if (!Number.isInteger(request.setIndex) || request.setIndex < 1 || request.setIndex > 99 || !validSetValues(request.values)) return { status: "invalid" };
  try {
    const session = await ensureSession(repository, request);
    if (!session) return { status: "no_workout" };
    await repository.saveSet({ sessionId: session.id, dayExerciseId: request.dayExerciseId, setIndex: request.setIndex, clientId: request.clientId, values: request.values });
    return { status: "saved" };
  } catch (error) {
    return error instanceof RefusedWriteError ? { status: "refused" } : { status: "unavailable" };
  }
}

export type FinishSessionResult = { status: "finished" } | { status: "no_workout" } | { status: "refused" } | { status: "unavailable" };

// Finishing marks the day completed, also when she logged no set.
export async function finishSession(repository: WorkoutRepository, request: SessionRequest): Promise<FinishSessionResult> {
  try {
    const session = await ensureSession(repository, request);
    if (!session) return { status: "no_workout" };
    await repository.completeSession(session.id);
    return { status: "finished" };
  } catch (error) {
    return error instanceof RefusedWriteError ? { status: "refused" } : { status: "unavailable" };
  }
}
