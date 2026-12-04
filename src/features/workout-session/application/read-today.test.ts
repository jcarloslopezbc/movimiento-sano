import { describe, expect, it, vi } from "vitest";

import type { ActiveEnrollment, DaySummary } from "../domain/workout";
import type { WorkoutRepository } from "./ports";
import { readToday } from "./read-today";

const ENROLLMENT: ActiveEnrollment = {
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

function repository(overrides: Partial<WorkoutRepository> = {}): WorkoutRepository {
  return {
    activeEnrollment: vi.fn(async () => ENROLLMENT),
    profile: vi.fn(async () => ({ environment: "home", level: "basic" }) as const),
    block: vi.fn(async () => ({ id: "b-2", title: "Bloque 2" })),
    routineForBlock: vi.fn(async () => ({ templateId: "t-1", title: "Casa básico", weekOffset: 4 })),
    days: vi.fn(async () => DAYS),
    exercises: vi.fn(async () => []),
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
    expect(await readToday(repository(), { userId: "u-1", today: "2026-12-01", completedDays: [1] })).toMatchObject({ day: DAYS[1], nextDayIndex: 2 });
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
});
