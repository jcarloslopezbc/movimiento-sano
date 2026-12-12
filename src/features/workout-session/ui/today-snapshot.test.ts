import { describe, expect, it } from "vitest";

import type { Environment } from "../domain/workout";
import type { TodayPage } from "./today-data";
import { mergeSnapshot, type SnapshotWeek, toSnapshotDay } from "./today-snapshot";

type Ready = Extract<TodayPage, { status: "ready" }>;

function page(overrides: Partial<Ready> = {}): Ready {
  return {
    status: "ready",
    programTitle: "Guía anual",
    blockPosition: 1,
    blockTitle: "Bloque 1",
    weekInBlock: 2,
    routineTitle: "Casa básico",
    environment: "home",
    versions: ["home"],
    days: [{ dayIndex: 1, title: "Pierna" }],
    nextDayIndex: 1,
    completedDays: [],
    day: { id: "d-1", dayIndex: 1, title: "Pierna", video: { title: "Día 1", url: "https://player.example/signed?token=abc" } },
    sessionClientId: "c-1",
    userId: "u-1",
    diary: { body: "Me sentí bien" } as unknown as Ready["diary"],
    exercises: [{ id: "x-1", demoVideo: { title: "Sentadilla", url: "https://player.example/x?token=def" } } as unknown as Ready["exercises"][number]],
    ...overrides,
  };
}

function week(environment: Environment, overrides: Partial<Ready> = {}): SnapshotWeek {
  const day = toSnapshotDay(page({ environment, ...overrides }));
  return { environment, blockPosition: day.blockPosition, weekInBlock: day.weekInBlock, days: [day] };
}

// odd/tasks/e20-offline-today.md S2, S8.
describe("toSnapshotDay", () => {
  it("keeps only the title of the day video and the demos (signed URLs expire) and leaves the diary out", () => {
    const day = toSnapshotDay(page());

    expect(day.day.video).toEqual({ title: "Día 1" });
    expect(day.exercises[0]!.demoVideo).toEqual({ title: "Sentadilla" });
    expect(day.diary).toBeNull();
    expect(JSON.stringify(day)).not.toContain("token=");
    expect(day).toMatchObject({ userId: "u-1", sessionClientId: "c-1", day: { id: "d-1", dayIndex: 1, title: "Pierna" } });
  });

  it("keeps a missing video missing", () => {
    expect(toSnapshotDay(page({ day: { id: "d-1", dayIndex: 1, title: "Pierna", video: null } })).day.video).toBeNull();
  });
});

describe("mergeSnapshot", () => {
  it("starts her snapshot with the week she just read", () => {
    expect(mergeSnapshot(null, "u-1", week("home"), 100)).toEqual({ userId: "u-1", savedAt: 100, environment: "home", weeks: { home: week("home") } });
  });

  it("replaces another user's snapshot instead of merging into it", () => {
    const previous = mergeSnapshot(null, "u-2", week("gym"), 50);
    expect(mergeSnapshot(previous, "u-1", week("home"), 100).weeks).toEqual({ home: week("home") });
  });

  it("keeps the other version she opened in the same week, with the completed days she has now", () => {
    const previous = mergeSnapshot(null, "u-1", week("gym"), 50);
    const merged = mergeSnapshot(previous, "u-1", week("home", { completedDays: [1], nextDayIndex: 2 }), 100);

    expect(merged.environment).toBe("home");
    expect(merged.weeks.gym?.days[0]).toMatchObject({ environment: "gym", completedDays: [1], nextDayIndex: 2 });
    expect(merged.weeks.home?.days[0]).toMatchObject({ completedDays: [1], nextDayIndex: 2 });
  });

  it("drops the other version once her block or week changed", () => {
    const previous = mergeSnapshot(null, "u-1", week("gym"), 50);
    expect(mergeSnapshot(previous, "u-1", week("home", { weekInBlock: 3 }), 100).weeks.gym).toBeUndefined();
    expect(mergeSnapshot(previous, "u-1", week("home", { blockPosition: 2 }), 100).weeks.gym).toBeUndefined();
  });

  it("replaces the week of the same version", () => {
    const previous = mergeSnapshot(null, "u-1", week("home"), 50);
    const fresh = week("home", { completedDays: [1] });
    expect(mergeSnapshot(previous, "u-1", fresh, 100).weeks).toEqual({ home: fresh });
  });
});
