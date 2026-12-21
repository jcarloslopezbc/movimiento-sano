import { describe, expect, it, vi } from "vitest";

import type { HabitRepository } from "./ports";
import { readHabitWeek, toggleHabit } from "./habits";

const HABITS = [
  { id: "h-1", title: "Moverme" },
  { id: "h-2", title: "Tomar dos litros de agua." },
];

function repository(overrides: Partial<HabitRepository> = {}): HabitRepository {
  return {
    activeHabits: vi.fn(async () => HABITS),
    checks: vi.fn(async () => [{ habitId: "h-1", day: "2026-12-07" }, { habitId: "h-1", day: "2026-12-09" }]),
    check: vi.fn(async () => undefined),
    uncheck: vi.fn(async () => undefined),
    canLog: vi.fn(async () => true),
    ...overrides,
  };
}

// odd/tasks/e14-wix-parity.md S4.
describe("readHabitWeek", () => {
  it("returns her active habits with the days of this week she checked", async () => {
    const repo = repository();
    const week = await readHabitWeek(repo, { userId: "u-1", today: "2026-12-09" });
    expect(week.days).toHaveLength(7);
    expect(week.habits).toEqual([
      { id: "h-1", title: "Moverme", checked: ["2026-12-07", "2026-12-09"] },
      { id: "h-2", title: "Tomar dos litros de agua.", checked: [] },
    ]);
    expect(repo.checks).toHaveBeenCalledWith("u-1", "2026-12-07", "2026-12-13");
  });

  // odd/tasks/e27-strength-launch.md S7: a student whose programs are all finished only reads her habits.
  it("is read-only when she can no longer log, and open otherwise", async () => {
    expect((await readHabitWeek(repository({ canLog: vi.fn(async () => false) }), { userId: "u-1", today: "2026-12-09" })).readOnly).toBe(true);
    expect((await readHabitWeek(repository(), { userId: "u-1", today: "2026-12-09" })).readOnly).toBe(false);
  });
});

describe("toggleHabit", () => {
  it("checks and unchecks a habit on a day that is open", async () => {
    const repo = repository();
    expect(await toggleHabit(repo, { userId: "u-1", today: "2026-12-09", habitId: "h-2", day: "2026-12-08", checked: true })).toEqual({ status: "saved" });
    expect(repo.check).toHaveBeenCalledWith("u-1", "h-2", "2026-12-08");
    expect(await toggleHabit(repo, { userId: "u-1", today: "2026-12-09", habitId: "h-1", day: "2026-12-09", checked: false })).toEqual({ status: "saved" });
    expect(repo.uncheck).toHaveBeenCalledWith("u-1", "h-1", "2026-12-09");
  });

  it("refuses a day that has not come or belongs to an earlier week, without writing", async () => {
    const repo = repository();
    expect(await toggleHabit(repo, { userId: "u-1", today: "2026-12-09", habitId: "h-1", day: "2026-12-10", checked: true })).toEqual({ status: "closed" });
    expect(await toggleHabit(repo, { userId: "u-1", today: "2026-12-09", habitId: "h-1", day: "2026-12-06", checked: false })).toEqual({ status: "closed" });
    expect(repo.check).not.toHaveBeenCalled();
    expect(repo.uncheck).not.toHaveBeenCalled();
  });

  it("reports storage failures", async () => {
    const repo = repository({ check: vi.fn(async () => { throw new Error("down"); }) });
    expect(await toggleHabit(repo, { userId: "u-1", today: "2026-12-09", habitId: "h-1", day: "2026-12-09", checked: true })).toEqual({ status: "unavailable" });
  });
});
