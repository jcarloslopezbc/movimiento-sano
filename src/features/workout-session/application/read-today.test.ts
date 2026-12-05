import { describe, expect, it, vi } from "vitest";

import type { ActiveEnrollment, DaySummary } from "../domain/workout";
import type { WorkoutRepository } from "./ports";
import { readToday } from "./read-today";

const ENROLLMENT: ActiveEnrollment = {
  id: "e-1",
  programId: "p-1",
  programTitle: "Guía anual",
  startsOn: "2026-12-01",
  unlockOffset: 0,
  blockFrom: null,
  blockTo: null,
};
const DAYS: DaySummary[] = [
  { id: "d-1", dayIndex: 1, title: "Pierna", video: null },
  { id: "d-2", dayIndex: 2, title: "Torso", video: { provider: "bunny", providerId: "guid", libraryId: null, title: "Día 2" } },
];

const BLOCK = { id: "b-2", title: "Bloque 2" };
const RULE = {
  rpeMin: null,
  rpeMax: null,
  rirTarget: null,
  progressionRule: "single_variable",
  fatigueGate: null,
} as const;

function repository(overrides: Partial<WorkoutRepository> = {}): WorkoutRepository {
  return {
    activeEnrollment: vi.fn(async () => ENROLLMENT),
    profile: vi.fn(async () => ({ environment: "home", level: "basic" }) as const),
    block: vi.fn(async () => BLOCK),
    blockProgression: vi.fn(async () => RULE),
    routineForBlock: vi.fn(async () => ({ templateId: "t-1", title: "Casa básico", weekOffset: 4 })),
    days: vi.fn(async () => DAYS),
    exercises: vi.fn(async () => []),
    completedDays: vi.fn(async () => []),
    openSession: vi.fn(async () => null),
    createSession: vi.fn(async () => ({ id: "s-1", clientId: "c-s-1" })),
    loggedSets: vi.fn(async () => []),
    latestSetValues: vi.fn(async () => ({})),
    recentSessions: vi.fn(async () => ({})),
    latestWeeklyFatigue: vi.fn(async () => null),
    saveSet: vi.fn(async () => undefined),
    completeSession: vi.fn(async () => undefined),
    ...overrides,
  };
}

describe("readToday", () => {
  it("resolves her block, the routine of her environment and level, the routine week and the next day", async () => {
    const repo = repository();
    const today = await readToday(repo, { userId: "u-1", today: "2027-01-12" });
    expect(today).toMatchObject({ status: "ready", blockPosition: 2, weekInBlock: 3, routineTitle: "Casa básico", nextDayIndex: 1, day: DAYS[0] });
    expect(repo.block).toHaveBeenCalledWith("p-1", 2);
    expect(repo.routineForBlock).toHaveBeenCalledWith("b-2", { environment: "home", level: "basic" });
    expect(repo.days).toHaveBeenCalledWith("t-1", 7);
    expect(repo.exercises).toHaveBeenCalledWith("d-1");
  });

  it("opens the day she asks for, and skips completed days for the next one", async () => {
    expect(await readToday(repository(), { userId: "u-1", today: "2026-12-01", dayIndex: 2 })).toMatchObject({ day: DAYS[1], nextDayIndex: 1 });
  });

  it("skips the days she completed in this block week for the next one", async () => {
    const repo = repository({ completedDays: vi.fn(async () => [1]) });
    expect(await readToday(repo, { userId: "u-1", today: "2027-01-12" })).toMatchObject({ day: DAYS[1], nextDayIndex: 2, completedDays: [1] });
    expect(repo.completedDays).toHaveBeenCalledWith("e-1", 2, 3);
  });

  it("keeps the last day as the next one once the whole week is completed", async () => {
    const repo = repository({ completedDays: vi.fn(async () => [1, 2]) });
    expect(await readToday(repo, { userId: "u-1", today: "2026-12-01" })).toMatchObject({ status: "ready", day: DAYS[1], nextDayIndex: 2, completedDays: [1, 2] });
  });

  it("returns the sets logged in the day's open session and her latest values per exercise as prefill", async () => {
    const squat = { id: "de-1", exerciseId: "x-1" };
    const plank = { id: "de-2", exerciseId: "x-2" };
    const logged = { clientId: "c-1", dayExerciseId: "de-1", setIndex: 1, weightKg: 40, reps: 10, durationS: null, rpe: null };
    const earlier = { weightKg: 35, reps: 12, durationS: null, rpe: 7 };
    const repo = repository({
      exercises: vi.fn(async () => [squat, plank] as never),
      openSession: vi.fn(async () => ({ id: "s-9", clientId: "c-s-9" })),
      loggedSets: vi.fn(async () => [logged, { ...logged, dayExerciseId: "de-other", clientId: "c-2" }]),
      latestSetValues: vi.fn(async () => ({ "x-1": earlier })),
    });
    const today = await readToday(repo, { userId: "u-1", today: "2026-12-01" });
    expect(today).toMatchObject({ session: { id: "s-9" } });
    if (today.status !== "ready") throw new Error("expected ready");
    expect(today.exercises[0]).toMatchObject({ loggedSets: [logged], prefill: earlier });
    expect(today.exercises[1]).toMatchObject({ loggedSets: [], prefill: null });
    expect(repo.openSession).toHaveBeenCalledWith({ enrollmentId: "e-1", dayId: "d-1", blockPosition: 1, week: 1 });
    expect(repo.loggedSets).toHaveBeenCalledWith("s-9");
    expect(repo.latestSetValues).toHaveBeenCalledWith(["x-1", "x-2"], "s-9");
  });

  it("says why there is no workout: no enrollment, not started, no onboarding, no routine", async () => {
    expect(await readToday(repository({ activeEnrollment: vi.fn(async () => null) }), { userId: "u-1", today: "2026-12-01" })).toEqual({ status: "no_enrollment" });
    expect(await readToday(repository(), { userId: "u-1", today: "2026-11-30" })).toEqual({ status: "not_started", programTitle: "Guía anual", startsOn: "2026-12-01" });
    expect(await readToday(repository({ profile: vi.fn(async () => null) }), { userId: "u-1", today: "2026-12-01" })).toEqual({ status: "no_onboarding" });
    const noRoutine = { status: "no_routine", programTitle: "Guía anual", blockPosition: 1, blockTitle: "Bloque 2" };
    expect(await readToday(repository({ routineForBlock: vi.fn(async () => null) }), { userId: "u-1", today: "2026-12-01" })).toEqual(noRoutine);
    expect(await readToday(repository({ days: vi.fn(async () => []) }), { userId: "u-1", today: "2026-12-01" })).toEqual(noRoutine);
    expect(await readToday(repository({ block: vi.fn(async () => null) }), { userId: "u-1", today: "2026-12-01" })).toEqual({ ...noRoutine, blockTitle: null });
  });

  describe("progression suggestion", () => {
    const squat = { id: "de-1", exerciseId: "x-1", setsScheme: [{ count: 3, unit: "reps", amount: 8, amountMax: 12 }] };
    const plank = { id: "de-2", exerciseId: "x-2", setsScheme: [{ count: 2, unit: "seconds", amount: 30 }] };
    const topSession = { sets: [1, 2, 3].map(() => ({ weightKg: 40, reps: 12, durationS: null, rpe: 7 })) };
    const withHistory = (overrides: Partial<WorkoutRepository> = {}) =>
      repository({
        exercises: vi.fn(async () => [squat, plank] as never),
        recentSessions: vi.fn(async () => ({ "x-1": [topSession, topSession] })),
        ...overrides,
      });

    async function ready(repo: WorkoutRepository) {
      const today = await readToday(repo, { userId: "u-1", today: "2026-12-01" });
      if (today.status !== "ready") throw new Error("expected ready");
      return today;
    }

    it("suggests per exercise from its last completed sessions, and none without history (S5)", async () => {
      const repo = withHistory();
      const today = await ready(repo);
      expect(today.exercises[0]?.suggestion).toMatchObject({ action: "add_load", amount: 2.5, unit: "kg" });
      expect(today.exercises[1]?.suggestion).toBeNull();
      expect(repo.recentSessions).toHaveBeenCalledWith(["x-1", "x-2"]);
    });

    it("passes the block's gate and her latest weekly fatigue to the engine", async () => {
      const repo = withHistory({
        blockProgression: vi.fn(async () => ({ ...RULE, progressionRule: "fatigue_gate" as const, fatigueGate: 8 })),
        latestWeeklyFatigue: vi.fn(async () => 9),
      });
      const today = await ready(repo);
      expect(today.exercises[0]?.suggestion).toMatchObject({ action: "hold" });
      expect(repo.latestWeeklyFatigue).toHaveBeenCalledWith("e-1");
    });

    it("never changes the prefill or the prescription (S4)", async () => {
      const earlier = { weightKg: 40, reps: 12, durationS: null, rpe: 7 };
      const today = await ready(withHistory({ latestSetValues: vi.fn(async () => ({ "x-1": earlier })) }));
      expect(today.exercises[0]).toMatchObject({ prefill: earlier, setsScheme: squat.setsScheme });
      expect(today.exercises[0]?.suggestion).toMatchObject({ action: expect.any(String), reason: expect.any(String) });
    });
  });
});
