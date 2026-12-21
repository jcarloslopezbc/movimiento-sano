import { describe, expect, it, vi } from "vitest";

import type { ActiveEnrollment } from "@/features/workout-session/domain/workout";

import type { WeightedSet } from "../domain/records";
import type { ProgressRepository } from "./ports";
import { readProgress } from "./read-progress";

const ENROLLMENT: ActiveEnrollment = {
  id: "e-1",
  programId: "p-1",
  programTitle: "Guía anual",
  startsOn: "2026-12-01",
  blockCount: 12,
  weeksPerBlock: 4,
  position: { blockPosition: 2, weekInBlock: 1 },
};
const BLOCKS = Array.from({ length: 12 }, (_, index) => ({ position: index + 1, title: `Bloque ${index + 1}`, purchased: index < 3 }));
const DAYS = [
  { weekFrom: 1, weekTo: 8, dayIndex: 1 },
  { weekFrom: 1, weekTo: 8, dayIndex: 2 },
];
const SET: WeightedSet = { exerciseId: "x-1", exerciseName: "Sentadilla", weightKg: 50, reps: 8, startedAt: "2027-01-04T15:00:00Z", blockPosition: 2 };

function repository(overrides: Partial<ProgressRepository> = {}): ProgressRepository {
  return {
    activeEnrollment: vi.fn(async () => ENROLLMENT),
    upcomingEnrollment: vi.fn(async () => null),
    profile: vi.fn(async () => ({ environment: "home", level: "basic" }) as const),
    blocks: vi.fn(async () => BLOCKS),
    routines: vi.fn(async () => [1, 2, 3].map((blockPosition) => ({ blockPosition, weekOffset: 0, days: DAYS }))),
    unpublishedWeeks: vi.fn(async () => []),
    completedSessions: vi.fn(async () => []),
    weightedSets: vi.fn(async () => []),
    ...overrides,
  };
}

describe("readProgress", () => {
  it("says there is no enrollment", async () => {
    const repo = repository({ activeEnrollment: vi.fn(async () => null) });
    expect(await readProgress(repo, { userId: "u-1", today: "2027-01-04" })).toEqual({ status: "no_enrollment" });
    expect(repo.completedSessions).not.toHaveBeenCalled();
  });

  it("says when her program starts when she only has a purchase that starts later (odd/tasks/e27-strength-launch.md S4)", async () => {
    const repo = repository({
      activeEnrollment: vi.fn(async () => null),
      upcomingEnrollment: vi.fn(async () => ({ programTitle: "Sistema de Fuerza Progresiva", startsOn: "2027-01-15" })),
    });
    expect(await readProgress(repo, { userId: "u-1", today: "2027-01-04" })).toEqual({
      status: "not_started",
      programTitle: "Sistema de Fuerza Progresiva",
      startsOn: "2027-01-15",
    });
    expect(repo.upcomingEnrollment).toHaveBeenCalledWith("u-1", "2027-01-04");
    expect(repo.completedSessions).not.toHaveBeenCalled();
  });

  it("says the program has not started yet when she has no position", async () => {
    const repo = repository({ activeEnrollment: vi.fn(async () => ({ ...ENROLLMENT, startsOn: "2027-02-01", position: null })) });
    expect(await readProgress(repo, { userId: "u-1", today: "2027-01-04" })).toEqual({ status: "not_started", programTitle: "Guía anual", startsOn: "2027-02-01" });
  });

  it("uses the enrollment of the Today screen: latest active, asked with the same date", async () => {
    const repo = repository();
    await readProgress(repo, { userId: "u-1", today: "2027-01-04" });
    expect(repo.activeEnrollment).toHaveBeenCalledWith("u-1", "2027-01-04");
    expect(repo.routines).toHaveBeenCalledWith("p-1", "basic");
    expect(repo.completedSessions).toHaveBeenCalledWith("e-1");
    expect(repo.weightedSets).toHaveBeenCalledWith("e-1");
  });

  it("collects the block map, adherence, records and chart for the current block", async () => {
    const repo = repository({
      completedSessions: vi.fn(async () => [
        { blockPosition: 1, week: 1, dayIndex: 1 },
        { blockPosition: 1, week: 1, dayIndex: 1 },
        { blockPosition: 1, week: 4, dayIndex: 2 },
        { blockPosition: 2, week: 1, dayIndex: 1 },
        { blockPosition: 2, week: 1, dayIndex: 2 },
      ]),
      weightedSets: vi.fn(async () => [SET, { ...SET, weightKg: null }]),
    });
    const progress = await readProgress(repo, { userId: "u-1", today: "2027-01-04" });
    expect(progress).toMatchObject({
      status: "ready",
      programTitle: "Guía anual",
      blockPosition: 2,
      blockTitle: "Bloque 2",
      weekInBlock: 1,
      adherence: { completed: 2, prescribed: 2, percent: 100 },
      records: { setInCurrentBlock: 1, records: [{ exerciseId: "x-1", weightKg: 50, reps: 8, achievedOn: "2027-01-04", blockPosition: 2 }] },
      weeklyTop: [{ exerciseId: "x-1", points: [{ weekStart: "2026-12-29", weekEnd: "2027-01-04", weightKg: 50, reps: 8 }] }],
    });
    if (progress.status !== "ready") throw new Error("not ready");
    expect(progress.blocks).toHaveLength(12);
    expect(progress.blocks[0]).toEqual({ position: 1, title: "Bloque 1", status: "completed", done: 2, prescribed: 8 });
    expect(progress.blocks[1]).toEqual({ position: 2, title: "Bloque 2", status: "current", weekInBlock: 1, done: 2, prescribed: 8 });
    expect(progress.blocks[2]).toEqual({ position: 3, title: "Bloque 3", status: "locked", opensAfterBlock: 2 });
    expect(progress.blocks[3]).toEqual({ position: 4, title: "Bloque 4", status: "not_purchased" });
  });

  // odd/tasks/e24-block-length.md S5: the screen shows the program's block length and all its weeks.
  it("reports 4 weeks per block for a 4-week program", async () => {
    expect(await readProgress(repository(), { userId: "u-1", today: "2027-01-04" })).toMatchObject({ weeksPerBlock: 4 });
  });

  it("covers the 8 weeks of an 8-week block: its length, sessions and prescribed days", async () => {
    const repo = repository({
      activeEnrollment: vi.fn(async () => ({ ...ENROLLMENT, weeksPerBlock: 8, position: { blockPosition: 2, weekInBlock: 6 } })),
      routines: vi.fn(async () => [{ blockPosition: 2, weekOffset: 0, days: DAYS }]),
      completedSessions: vi.fn(async () => [
        { blockPosition: 2, week: 1, dayIndex: 1 },
        { blockPosition: 2, week: 6, dayIndex: 2 },
        { blockPosition: 2, week: 8, dayIndex: 1 },
      ]),
    });
    const progress = await readProgress(repo, { userId: "u-1", today: "2027-01-04" });
    if (progress.status !== "ready") throw new Error("not ready");
    expect(progress.weeksPerBlock).toBe(8);
    // Elapsed weeks 1-6 prescribe 2 days each; the week 8 session is not elapsed yet.
    expect(progress.adherence).toEqual({ completed: 2, prescribed: 12, percent: 17 });
    expect(progress.blocks[1]).toEqual({ position: 2, title: "Bloque 2", status: "current", weekInBlock: 6, done: 3, prescribed: 16 });
  });

  it("is ready without prescribed days when she has not answered onboarding or the block has no routine", async () => {
    const noProfile = repository({ profile: vi.fn(async () => null) });
    expect(await readProgress(noProfile, { userId: "u-1", today: "2027-01-04" })).toMatchObject({ status: "ready", adherence: { prescribed: 0, percent: null } });
    expect(noProfile.routines).not.toHaveBeenCalled();
    const noRoutine = repository({ routines: vi.fn(async () => []) });
    expect(await readProgress(noRoutine, { userId: "u-1", today: "2027-01-04" })).toMatchObject({ status: "ready", adherence: { prescribed: 0, percent: null } });
  });

  it("prescribes the days of every version of the block once (odd/tasks/e14-wix-parity.md S1)", async () => {
    const repo = repository({
      routines: vi.fn(async () => [
        { blockPosition: 1, weekOffset: 0, days: [{ weekFrom: 1, weekTo: 4, dayIndex: 1 }, { weekFrom: 1, weekTo: 4, dayIndex: 3 }] },
        { blockPosition: 1, weekOffset: 0, days: [{ weekFrom: 1, weekTo: 4, dayIndex: 1 }, { weekFrom: 1, weekTo: 4, dayIndex: 2 }] },
      ]),
    });
    const progress = await readProgress(repo, { userId: "u-1", today: "2027-01-04" });
    expect(progress).toMatchObject({ blocks: expect.arrayContaining([expect.objectContaining({ position: 1, prescribed: 12 })]) });
  });

  it("counts the routine weeks with the block's week offset", async () => {
    const repo = repository({ routines: vi.fn(async () => [{ blockPosition: 2, weekOffset: 6, days: [{ weekFrom: 1, weekTo: 8, dayIndex: 1 }] }]) });
    const progress = await readProgress(repo, { userId: "u-1", today: "2027-01-04" });
    // Block weeks 1-2 map to routine weeks 7-8; weeks 3-4 would be routine weeks 9-10 (no day).
    expect(progress).toMatchObject({ blocks: expect.arrayContaining([expect.objectContaining({ position: 2, prescribed: 2 })]) });
  });

  // odd/tasks/e27-strength-launch.md S6: the days of an unpublished week are not prescribed to her yet.
  it("does not count the days prescribed in a week that is not published", async () => {
    const repo = repository({
      activeEnrollment: vi.fn(async () => ({ ...ENROLLMENT, position: { blockPosition: 2, weekInBlock: 3 } })),
      routines: vi.fn(async () => [{ blockPosition: 2, weekOffset: 0, days: DAYS }]),
      unpublishedWeeks: vi.fn(async () => [{ blockPosition: 2, week: 2 }]),
    });
    const progress = await readProgress(repo, { userId: "u-1", today: "2027-01-04" });
    if (progress.status !== "ready") throw new Error("not ready");
    // Weeks 1 and 3 elapsed with 2 days each; week 2 is not published.
    expect(progress.adherence).toMatchObject({ prescribed: 4 });
    expect(progress.blocks[1]).toMatchObject({ prescribed: 6 });
  });
});
