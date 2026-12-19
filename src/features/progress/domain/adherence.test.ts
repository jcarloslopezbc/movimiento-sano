import { describe, expect, it } from "vitest";

import { adherence, completedCount, prescribedDays, prescribedDaysAcross, type CompletedSession, type RoutineDay } from "./adherence";

const DAYS: RoutineDay[] = [
  { weekFrom: 1, weekTo: 4, dayIndex: 1 },
  { weekFrom: 1, weekTo: 4, dayIndex: 2 },
  { weekFrom: 1, weekTo: 8, dayIndex: 3 },
  { weekFrom: 5, weekTo: 8, dayIndex: 4 },
];

describe("prescribedDays", () => {
  it.each([
    { weekOffset: 0, week: 1, expected: 3 },
    { weekOffset: 0, week: 4, expected: 3 },
    { weekOffset: 4, week: 1, expected: 2 },
    { weekOffset: 4, week: 4, expected: 2 },
    { weekOffset: 8, week: 1, expected: 0 },
  ])("counts $expected days at routine week offset $weekOffset + $week", ({ weekOffset, week, expected }) => {
    expect(prescribedDays(DAYS, weekOffset, week)).toBe(expected);
  });
});

// odd/tasks/e14-wix-parity.md S1: a block may use the video and the machines version; a day index
// either version prescribes counts once, each version with its own week offset.
describe("prescribedDaysAcross", () => {
  it("counts each day index once across the versions of the block", () => {
    const video = { weekOffset: 0, days: [{ weekFrom: 1, weekTo: 4, dayIndex: 1 }, { weekFrom: 1, weekTo: 4, dayIndex: 3 }] };
    const machines = { weekOffset: 4, days: [{ weekFrom: 5, weekTo: 8, dayIndex: 1 }, { weekFrom: 5, weekTo: 8, dayIndex: 2 }] };
    expect(prescribedDaysAcross([video, machines], 1)).toBe(3);
    expect(prescribedDaysAcross([video], 1)).toBe(2);
    expect(prescribedDaysAcross([], 1)).toBe(0);
  });
});

const done = (blockPosition: number, week: number, dayIndex: number): CompletedSession => ({ blockPosition, week, dayIndex });

describe("completedCount", () => {
  it("counts a (block, week, day) once however many sessions completed it", () => {
    const sessions = [done(1, 1, 1), done(1, 1, 1), done(1, 1, 2), done(1, 2, 1), done(2, 1, 1)];
    expect(completedCount(sessions, 1)).toBe(3);
    expect(completedCount(sessions, 1, 1)).toBe(2);
    expect(completedCount(sessions, 2)).toBe(1);
    expect(completedCount(sessions, 3)).toBe(0);
  });

  it("counts every week of the block by default, 8-week blocks included", () => {
    expect(completedCount([done(1, 1, 1), done(1, 5, 1), done(1, 8, 2)], 1)).toBe(3);
  });
});

describe("adherence", () => {
  const perWeek = () => 3;

  it("is sessions completed over days prescribed in the weeks elapsed, the current week included", () => {
    const sessions = [done(2, 1, 1), done(2, 1, 2), done(2, 1, 3), done(2, 2, 1)];
    expect(adherence({ blockPosition: 2, weekInBlock: 2, sessions, prescribedInWeek: perWeek })).toEqual({ completed: 4, prescribed: 6, percent: 67 });
  });

  it("does not count other blocks nor weeks that have not come yet", () => {
    const sessions = [done(1, 1, 1), done(2, 3, 1), done(2, 1, 1)];
    expect(adherence({ blockPosition: 2, weekInBlock: 1, sessions, prescribedInWeek: perWeek })).toEqual({ completed: 1, prescribed: 3, percent: 33 });
  });

  it("counts the four weeks on the last one and can reach 100", () => {
    const sessions = [1, 2, 3, 4].flatMap((week) => [done(1, week, 1), done(1, week, 2), done(1, week, 3)]);
    expect(adherence({ blockPosition: 1, weekInBlock: 4, sessions, prescribedInWeek: perWeek })).toEqual({ completed: 12, prescribed: 12, percent: 100 });
  });

  it("follows the routine days of each week", () => {
    const result = adherence({ blockPosition: 1, weekInBlock: 3, sessions: [done(1, 1, 1)], prescribedInWeek: (week) => (week === 2 ? 0 : 2) });
    expect(result).toEqual({ completed: 1, prescribed: 4, percent: 25 });
  });

  it("has no percent without prescribed days", () => {
    expect(adherence({ blockPosition: 1, weekInBlock: 2, sessions: [], prescribedInWeek: () => 0 })).toEqual({ completed: 0, prescribed: 0, percent: null });
  });
});
