import { describe, expect, it } from "vitest";

import { habitWeek, isOpenDay } from "./habits";

// odd/tasks/e14-wix-parity.md S4: Monday to Sunday of the current week ("L M M J V S D").
describe("habitWeek", () => {
  it("lists Monday to Sunday of today's week, marking today and the days that have come", () => {
    const week = habitWeek("2026-12-09"); // Wednesday
    expect(week.map((day) => day.date)).toEqual(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
    expect(week.map((day) => day.label)).toEqual(["L", "M", "M", "J", "V", "S", "D"]);
    expect(week.map((day) => day.open)).toEqual([true, true, true, false, false, false, false]);
    expect(week.find((day) => day.today)?.date).toBe("2026-12-09");
  });

  it("starts on Monday when today is Sunday or Monday", () => {
    expect(habitWeek("2026-12-13")[0]!.date).toBe("2026-12-07");
    expect(habitWeek("2026-12-14")[0]!.date).toBe("2026-12-14");
  });
});

describe("isOpenDay", () => {
  it("is open from Monday of this week up to today", () => {
    expect(isOpenDay("2026-12-07", "2026-12-09")).toBe(true);
    expect(isOpenDay("2026-12-09", "2026-12-09")).toBe(true);
    expect(isOpenDay("2026-12-10", "2026-12-09")).toBe(false);
    expect(isOpenDay("2026-12-06", "2026-12-09")).toBe(false);
    expect(isOpenDay("not-a-date", "2026-12-09")).toBe(false);
  });
});
