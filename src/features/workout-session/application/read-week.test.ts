import { describe, expect, it, vi } from "vitest";

import type { ActiveEnrollment, DaySummary } from "../domain/workout";
import type { WorkoutRepository } from "./ports";
import { readTodayWeek, readWeek } from "./read-week";

const ENROLLMENT: ActiveEnrollment = {
  id: "e-1",
  programId: "p-1",
  programTitle: "Guía anual",
  startsOn: "2026-12-01",
  blockCount: 12,
  weeksPerBlock: 4,
  position: { blockPosition: 1, weekInBlock: 1 },
};
const HOME = { environment: "home", templateId: "t-home", title: "Casa básico", weekOffset: 0 } as const;
const GYM = { environment: "gym", templateId: "t-gym", title: "Gimnasio básico", weekOffset: 0 } as const;
const HOME_DAYS: DaySummary[] = [
  { id: "h-1", dayIndex: 1, title: "Pierna en casa", video: null },
  { id: "h-2", dayIndex: 2, title: "Torso en casa", video: null },
];
const GYM_DAYS: DaySummary[] = [
  { id: "g-1", dayIndex: 1, title: "Pierna en máquinas", video: null },
  { id: "g-2", dayIndex: 2, title: "Torso en máquinas", video: null },
  { id: "g-3", dayIndex: 3, title: "Cardio en máquinas", video: null },
];

function repository(overrides: Partial<WorkoutRepository> = {}): WorkoutRepository {
  return {
    activeEnrollment: vi.fn(async () => ENROLLMENT),
    upcomingEnrollment: vi.fn(async () => null),
    profile: vi.fn(async () => ({ environment: "home", level: "basic" }) as const),
    block: vi.fn(async () => ({ id: "b-1", title: "Bloque 1" })),
    weekPublished: vi.fn(async () => true),
    unpublishedVersions: vi.fn(async () => []),
    blockProgression: vi.fn(async () => null),
    routinesForBlock: vi.fn(async () => [HOME, GYM]),
    days: vi.fn(async (templateId: string) => (templateId === "t-home" ? HOME_DAYS : GYM_DAYS)),
    exercises: vi.fn(async () => []),
    completedDays: vi.fn(async () => [1]),
    openSession: vi.fn(async () => null),
    createSession: vi.fn(async () => ({ id: "s-1", clientId: "c-s-1" })),
    loggedSets: vi.fn(async () => []),
    latestSetValues: vi.fn(async () => ({})),
    recentSessions: vi.fn(async () => ({})),
    latestWeeklyFatigue: vi.fn(async () => null),
    saveSet: vi.fn(async () => undefined),
    completeSession: vi.fn(async () => undefined),
    sessionDiary: vi.fn(async () => null),
    saveDiary: vi.fn(async () => undefined),
    purchasedBlocks: vi.fn(async () => []),
    advanceWeek: vi.fn(async () => ({ position: { blockPosition: 1, weekInBlock: 1 }, moved: false })),
    ...overrides,
  };
}

// odd/tasks/e20-offline-today.md S2: every day of her current week, in the version she uses.
describe("readWeek", () => {
  it("reads every day of the week in the version she uses, as Today would show each day", async () => {
    const week = await readWeek(repository(), { userId: "u-1", today: "2026-12-01", environment: "gym" });

    expect(week?.environment).toBe("gym");
    expect(week?.days.map((day) => [day.day.id, day.environment])).toEqual([
      ["g-1", "gym"],
      ["g-2", "gym"],
      ["g-3", "gym"],
    ]);
    expect(week?.days.every((day) => day.nextDayIndex === 2 && day.completedDays.join() === "1")).toBe(true);
  });

  it("uses her onboarding version when she did not switch, and a day only the other version has in that one", async () => {
    const week = await readWeek(repository(), { userId: "u-1", today: "2026-12-01", environment: null });

    expect(week?.environment).toBe("home");
    expect(week?.days.map((day) => [day.day.id, day.environment])).toEqual([
      ["h-1", "home"],
      ["h-2", "home"],
      ["g-3", "gym"],
    ]);
  });

  it("reads what the days share once, and each day's own exercises and session", async () => {
    const repo = repository();
    await readWeek(repo, { userId: "u-1", today: "2026-12-01", environment: "gym" });

    expect(repo.activeEnrollment).toHaveBeenCalledTimes(1);
    expect(repo.profile).toHaveBeenCalledTimes(1);
    expect(repo.routinesForBlock).toHaveBeenCalledTimes(1);
    expect(repo.days).toHaveBeenCalledTimes(2);
    expect(repo.completedDays).toHaveBeenCalledTimes(1);
    expect(vi.mocked(repo.exercises).mock.calls.map(([dayId]) => dayId).sort()).toEqual(["g-1", "g-2", "g-3"]);
    expect(repo.openSession).toHaveBeenCalledTimes(3);
  });

  it("has no week when Today has no workout", async () => {
    expect(await readWeek(repository({ activeEnrollment: vi.fn(async () => null) }), { userId: "u-1", today: "2026-12-01", environment: null })).toBeNull();
  });

  it("fails like Today when storage fails", async () => {
    const repo = repository({ exercises: vi.fn(async () => Promise.reject(new Error("down"))) });
    await expect(readWeek(repo, { userId: "u-1", today: "2026-12-01", environment: null })).rejects.toThrow("down");
  });
});

// odd/tasks/e22-instant-day-switch.md S2: Today loads the day she asked for and the rest of her week
// in the same version, so the phone switches days without asking the server again.
describe("readTodayWeek", () => {
  it("reads the day she asks for and every day of the week in the version shown", async () => {
    const { today, week: read } = await readTodayWeek(repository(), { userId: "u-1", today: "2026-12-01", dayIndex: 2, environment: "gym" });
    const week = await read;

    expect(today).toMatchObject({ status: "ready", environment: "gym", day: { id: "g-2" } });
    expect(week.map((day) => day.day.id)).toEqual(["g-1", "g-2", "g-3"]);
    expect(week[1]).toBe(today);
  });

  it("uses the version Today opens by default when she did not choose one", async () => {
    const week = await (await readTodayWeek(repository(), { userId: "u-1", today: "2026-12-01", dayIndex: null, environment: null })).week;

    expect(week.map((day) => [day.day.id, day.environment])).toEqual([
      ["h-1", "home"],
      ["h-2", "home"],
      ["g-3", "gym"],
    ]);
  });

  it("reads what the days share once", async () => {
    const repo = repository();
    await (await readTodayWeek(repo, { userId: "u-1", today: "2026-12-01", dayIndex: 1, environment: "gym" })).week;

    expect(repo.activeEnrollment).toHaveBeenCalledTimes(1);
    expect(repo.routinesForBlock).toHaveBeenCalledTimes(1);
    expect(repo.exercises).toHaveBeenCalledTimes(3);
  });

  it("has Today's answer and no week when Today has no workout", async () => {
    const { today, week } = await readTodayWeek(repository({ activeEnrollment: vi.fn(async () => null) }), { userId: "u-1", today: "2026-12-01", dayIndex: null, environment: null });

    expect(today).toEqual({ status: "no_enrollment" });
    expect(await week).toEqual([]);
  });

  it("has the day before the rest of the week is read", async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    const repo = repository({ exercises: vi.fn(async (dayId: string) => (dayId === "g-1" ? [] : (await held, []))) });
    const { today, week } = await readTodayWeek(repo, { userId: "u-1", today: "2026-12-01", dayIndex: 1, environment: "gym" });

    expect(today).toMatchObject({ status: "ready", day: { id: "g-1" } });
    release();
    expect((await week).map((day) => day.day.id)).toEqual(["g-1", "g-2", "g-3"]);
  });

  it("fails only the week when a read of another day fails", async () => {
    const repo = repository({ exercises: vi.fn(async (dayId: string) => (dayId === "g-1" ? [] : Promise.reject(new Error("exercises down")))) });
    const { today, week } = await readTodayWeek(repo, { userId: "u-1", today: "2026-12-01", dayIndex: 1, environment: "gym" });

    expect(today).toMatchObject({ status: "ready" });
    await expect(week).rejects.toThrow("exercises down");
  });
});
