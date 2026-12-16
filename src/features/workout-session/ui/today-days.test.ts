import { describe, expect, it } from "vitest";

import { dayInWeek, shownDay } from "./today-days";

const week = [
  { day: { dayIndex: 1 }, environment: "home" as const, nextDayIndex: 2 },
  { day: { dayIndex: 2 }, environment: "home" as const, nextDayIndex: 2 },
  { day: { dayIndex: 3 }, environment: "gym" as const, nextDayIndex: 2 },
];

// odd/tasks/e22-instant-day-switch.md S3: the phone already has the week; the URL says which day.
describe("dayInWeek", () => {
  it("finds the day of the URL in the version it names", () => {
    expect(dayInWeek(week, { dia: "2", modo: "casa" })).toBe(week[1]);
    expect(dayInWeek(week, { dia: "3", modo: "maquinas" })).toBe(week[2]);
  });

  it("has no day for another version, an unknown day or a malformed one: the server shows those", () => {
    expect(dayInWeek(week, { dia: "1", modo: "maquinas" })).toBeNull();
    expect(dayInWeek(week, { dia: "5", modo: "casa" })).toBeNull();
    expect(dayInWeek(week, { dia: "dos", modo: "casa" })).toBeNull();
  });

  it("takes the day in whichever version the week has it when the URL names no version", () => {
    expect(dayInWeek(week, { dia: "3", modo: null })).toBe(week[2]);
  });
});

describe("shownDay", () => {
  it("shows the URL's day, else the day the server rendered", () => {
    expect(shownDay(week, week[0]!, { dia: "2", modo: "casa" })).toBe(week[1]);
    expect(shownDay(week, week[0]!, { dia: "2", modo: "maquinas" })).toBe(week[0]);
  });

  // Like the server: Today without a day opens her next day, whichever day the week was last loaded for.
  it("shows her next day when the URL names no day", () => {
    expect(shownDay(week, week[0]!, { dia: null, modo: null })).toBe(week[1]);
    expect(shownDay(week, week[0]!, { dia: null, modo: "casa" })).toBe(week[1]);
  });
});
