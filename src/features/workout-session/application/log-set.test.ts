import { describe, expect, it, vi } from "vitest";

import type { ActiveEnrollment } from "../domain/workout";
import { finishSession, logSet } from "./log-set";
import { RefusedWriteError, type WorkoutRepository } from "./ports";

const ENROLLMENT: ActiveEnrollment = {
  id: "e-1",
  programId: "p-1",
  programTitle: "Guía anual",
  startsOn: "2027-01-01",
  blockCount: 12,
  weeksPerBlock: 4,
  position: { blockPosition: 1, weekInBlock: 2 },
};
const SESSION = { id: "s-1", clientId: "c-session" };

function repository(overrides: Partial<WorkoutRepository> = {}): WorkoutRepository {
  return {
    activeEnrollment: vi.fn(async () => ENROLLMENT),
    openSession: vi.fn(async () => null),
    createSession: vi.fn(async () => SESSION),
    saveSet: vi.fn(async () => undefined),
    completeSession: vi.fn(async () => undefined),
    ...overrides,
  } as unknown as WorkoutRepository;
}

const REQUEST = {
  userId: "u-1",
  today: "2027-01-12",
  dayId: "d-1",
  sessionClientId: "c-session",
  dayExerciseId: "de-1",
  setIndex: 2,
  clientId: "c-set",
  values: { weightKg: 42.5, reps: 9, durationS: null, rpe: 8 },
};

describe("logSet", () => {
  it("opens the day's session on the first set, in her block and week, and saves the set by client id", async () => {
    const repo = repository();
    expect(await logSet(repo, REQUEST)).toEqual({ status: "saved" });
    expect(repo.createSession).toHaveBeenCalledWith({ userId: "u-1", enrollmentId: "e-1", dayId: "d-1", blockPosition: 1, week: 2, clientId: "c-session" });
    expect(repo.saveSet).toHaveBeenCalledWith({ sessionId: "s-1", dayExerciseId: "de-1", setIndex: 2, clientId: "c-set", values: REQUEST.values });
  });

  it("reuses the open session instead of creating another", async () => {
    const repo = repository({ openSession: vi.fn(async () => ({ id: "s-7", clientId: "c-7" })) });
    expect(await logSet(repo, REQUEST)).toEqual({ status: "saved" });
    expect(repo.createSession).not.toHaveBeenCalled();
    expect(repo.saveSet).toHaveBeenCalledWith(expect.objectContaining({ sessionId: "s-7" }));
  });

  it("recovers when another request opened the session first", async () => {
    const openSession = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "s-8", clientId: "c-8" });
    const repo = repository({ openSession, createSession: vi.fn(async () => { throw new Error("duplicate"); }) });
    expect(await logSet(repo, REQUEST)).toEqual({ status: "saved" });
    expect(repo.saveSet).toHaveBeenCalledWith(expect.objectContaining({ sessionId: "s-8" }));
  });

  it("refuses values outside the limits and sets with nothing in them", async () => {
    const bad = [
      { weightKg: -1, reps: 10, durationS: null, rpe: null },
      { weightKg: 10, reps: 1.5, durationS: null, rpe: null },
      { weightKg: 10, reps: 10, durationS: null, rpe: 11 },
      { weightKg: 10, reps: 10, durationS: null, rpe: 0.5 },
      { weightKg: null, reps: null, durationS: null, rpe: 7 },
    ];
    for (const values of bad) {
      const repo = repository();
      expect(await logSet(repo, { ...REQUEST, values })).toEqual({ status: "invalid" });
      expect(repo.saveSet).not.toHaveBeenCalled();
    }
  });

  it("says when she has no workout to log into, and when storage fails", async () => {
    expect(await logSet(repository({ activeEnrollment: vi.fn(async () => null) }), REQUEST)).toEqual({ status: "no_workout" });
    expect(await logSet(repository({ saveSet: vi.fn(async () => { throw new Error("down"); }) }), REQUEST)).toEqual({ status: "unavailable" });
  });

  // A write the database refuses for good (a constraint, RLS) must not be retried by the phone's
  // queue forever (S5): it is "refused", not "unavailable".
  it("says when storage refuses the set for good", async () => {
    const refuse = vi.fn(async () => {
      throw new RefusedWriteError("the set");
    });
    expect(await logSet(repository({ saveSet: refuse }), REQUEST)).toEqual({ status: "refused" });
    expect(await logSet(repository({ createSession: refuse }), REQUEST)).toEqual({ status: "refused" });
  });
});

describe("finishSession", () => {
  it("marks the day's open session completed", async () => {
    const repo = repository({ openSession: vi.fn(async () => ({ id: "s-7", clientId: "c-7" })) });
    expect(await finishSession(repo, { userId: "u-1", today: "2027-01-12", dayId: "d-1", sessionClientId: "c-session" })).toEqual({ status: "finished" });
    expect(repo.completeSession).toHaveBeenCalledWith("s-7");
  });

  it("completes a day she logged nothing in by opening its session first", async () => {
    const repo = repository();
    expect(await finishSession(repo, { userId: "u-1", today: "2027-01-12", dayId: "d-1", sessionClientId: "c-session" })).toEqual({ status: "finished" });
    expect(repo.completeSession).toHaveBeenCalledWith("s-1");
  });

  it("says when she has no workout, and when storage fails", async () => {
    const request = { userId: "u-1", today: "2027-01-12", dayId: "d-1", sessionClientId: "c-session" };
    expect(await finishSession(repository({ activeEnrollment: vi.fn(async () => null) }), request)).toEqual({ status: "no_workout" });
    expect(await finishSession(repository({ completeSession: vi.fn(async () => { throw new Error("down"); }) }), request)).toEqual({ status: "unavailable" });
    expect(await finishSession(repository({ completeSession: vi.fn(async () => { throw new RefusedWriteError("the session"); }) }), request)).toEqual({ status: "refused" });
  });
});
