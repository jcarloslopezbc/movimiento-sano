import { describe, expect, it } from "vitest";

import type { StoredEntry } from "../application/sync-queue";
import type { Environment, LoggedSet } from "../domain/workout";
import { chooseOfflineDay, onlineDestination, overlayQueue, staleCopySavedOn } from "./offline-today";
import type { SnapshotDay, TodaySnapshot } from "./today-snapshot";

function day(dayIndex: number, environment: Environment, overrides: Partial<SnapshotDay> = {}): SnapshotDay {
  return {
    status: "ready",
    programTitle: "Guía anual",
    blockPosition: 1,
    blockTitle: "Bloque 1",
    weekInBlock: 1,
    routineTitle: environment === "home" ? "Casa" : "Máquinas",
    environment,
    versions: ["home", "gym"],
    days: [
      { dayIndex: 1, title: "Pierna" },
      { dayIndex: 2, title: "Torso" },
    ],
    nextDayIndex: 2,
    completedDays: [1],
    day: { id: `${environment}-${dayIndex}`, dayIndex, title: `Día ${dayIndex} ${environment}`, video: null },
    sessionClientId: `session-${environment}-${dayIndex}`,
    userId: "u-1",
    diary: null,
    exercises: [
      { id: `x-${environment}-${dayIndex}`, loggedSets: [] as LoggedSet[] } as unknown as SnapshotDay["exercises"][number],
    ],
    ...overrides,
  };
}

const SNAPSHOT: TodaySnapshot = {
  userId: "u-1",
  savedAt: 1,
  environment: "home",
  weeks: {
    home: { environment: "home", blockPosition: 1, weekInBlock: 1, days: [day(1, "home"), day(2, "home")] },
    gym: { environment: "gym", blockPosition: 1, weekInBlock: 1, days: [day(1, "gym"), day(2, "gym")] },
  },
};

// odd/tasks/e20-offline-today.md S3: the same day and version the URL asks for, like Today online.
describe("chooseOfflineDay", () => {
  it("opens the day and version of the URL", () => {
    expect(chooseOfflineDay(SNAPSHOT, { dia: "1", modo: "maquinas" })?.day.id).toBe("gym-1");
  });

  it("opens the next day to do in the version she used last when the URL names none", () => {
    expect(chooseOfflineDay(SNAPSHOT, { dia: null, modo: null })?.day.id).toBe("home-2");
  });

  it("falls back to the version she used last and the next day for a version or day it does not have", () => {
    const homeOnly = { ...SNAPSHOT, weeks: { home: SNAPSHOT.weeks.home } };
    expect(chooseOfflineDay(homeOnly, { dia: "9", modo: "maquinas" })?.day.id).toBe("home-2");
  });

  it("ignores a day or version it cannot read", () => {
    expect(chooseOfflineDay(SNAPSHOT, { dia: "abc", modo: "playa" })?.day.id).toBe("home-2");
    expect(chooseOfflineDay(SNAPSHOT, { dia: "0", modo: null })?.day.id).toBe("home-2");
  });

  it("opens the only version on the phone when it is not the one she used last", () => {
    const gymOnly = { ...SNAPSHOT, weeks: { gym: SNAPSHOT.weeks.gym } };
    expect(chooseOfflineDay(gymOnly, { dia: "1", modo: null })?.day.id).toBe("gym-1");
  });

  it("offers only the versions on the phone", () => {
    expect(chooseOfflineDay(SNAPSHOT, { dia: "1", modo: "casa" })?.versions).toEqual(["home", "gym"]);
    expect(chooseOfflineDay({ ...SNAPSHOT, weeks: { home: SNAPSHOT.weeks.home } }, { dia: "1", modo: "casa" })?.versions).toEqual(["home"]);
  });

  it("has nothing to open without a week", () => {
    expect(chooseOfflineDay({ ...SNAPSHOT, weeks: {} }, { dia: null, modo: null })).toBeNull();
  });
});

function setEntry(dayId: string, dayExerciseId: string, setIndex: number, clientId: string, seq: number, sessionClientId = "queued-session"): StoredEntry {
  return {
    kind: "set",
    id: clientId,
    userId: "u-1",
    seq,
    input: { dayId, sessionClientId, dayExerciseId, setIndex, clientId, values: { weightKg: 40, reps: 10, durationS: null, rpe: 8 } },
  };
}

// odd/tasks/e20-offline-today.md S4: what she logged on the phone shows over the copy.
describe("overlayQueue", () => {
  const saved: LoggedSet = { clientId: "c-saved", dayExerciseId: "x-home-2", setIndex: 1, weightKg: 30, reps: 12, durationS: null, rpe: 7 };
  const base = day(2, "home", {
    sessionClientId: "fresh",
    exercises: [{ id: "x-home-2", loggedSets: [saved] } as unknown as SnapshotDay["exercises"][number]],
  });

  it("adds the sets waiting on the phone for this day, and a set saved again replaces the stored one", () => {
    const shown = overlayQueue(base, [setEntry("home-2", "x-home-2", 2, "c-new", 1), setEntry("home-2", "x-home-2", 1, "c-saved", 2)]);
    expect(shown.exercises[0]!.loggedSets).toEqual([
      { clientId: "c-saved", dayExerciseId: "x-home-2", setIndex: 1, weightKg: 40, reps: 10, durationS: null, rpe: 8 },
      { clientId: "c-new", dayExerciseId: "x-home-2", setIndex: 2, weightKg: 40, reps: 10, durationS: null, rpe: 8 },
    ]);
  });

  it("keeps logging in the session the waiting sets opened", () => {
    expect(overlayQueue(base, [setEntry("home-2", "x-home-2", 2, "c-new", 1, "offline-session")]).sessionClientId).toBe("offline-session");
  });

  it("leaves out the entries of other days and the finish", () => {
    const finish: StoredEntry = { kind: "finish", id: "finish:fresh", userId: "u-1", seq: 3, input: { dayId: "home-2", sessionClientId: "fresh" } };
    expect(overlayQueue(base, [setEntry("home-1", "x-home-1", 1, "c-other", 1), finish])).toEqual(base);
  });
});

// odd/tasks/e20-offline-today.md S8 (L13): opened directly while online, Today from the phone goes to the
// server's Today, which needs her session; served by the worker at /app it stays.
describe("onlineDestination", () => {
  it("sends a direct visit while online to Today on the server, with the same day and version", () => {
    expect(onlineDestination({ pathname: "/~hoy", search: "?dia=2&modo=casa" }, true)).toBe("/app?dia=2&modo=casa");
    expect(onlineDestination({ pathname: "/~hoy", search: "" }, true)).toBe("/app");
    expect(onlineDestination({ pathname: "/~hoy/", search: "?dia=1" }, true)).toBe("/app?dia=1");
  });

  it("stays without a connection, and when the worker serves it at /app", () => {
    expect(onlineDestination({ pathname: "/~hoy", search: "" }, false)).toBeNull();
    expect(onlineDestination({ pathname: "/app", search: "?dia=2" }, true)).toBeNull();
  });
});

// A copy saved more than a week ago is shown with the date it was saved (stale copy notice). Weeks no
// longer end on a date (odd/tasks/e21-week-by-completion.md S9): only the age of the copy counts.
describe("staleCopySavedOn", () => {
  // 2026-12-03 12:00 in Mexico City.
  const savedAt = Date.parse("2026-12-03T18:00:00Z");
  const copy = (endsOn?: string): TodaySnapshot => ({
    ...SNAPSHOT,
    savedAt,
    weeks: { home: { ...SNAPSHOT.weeks.home!, ...(endsOn ? { endsOn } : {}) } },
  });

  it("says nothing during the 7 days after the save", () => {
    expect(staleCopySavedOn(copy(), "2026-12-03")).toBeNull();
    expect(staleCopySavedOn(copy(), "2026-12-09")).toBeNull();
  });

  it("gives the date the copy was saved after 7 days", () => {
    expect(staleCopySavedOn(copy(), "2026-12-10")).toBe("2026-12-03");
  });

  it("ignores the calendar week end older copies kept", () => {
    expect(staleCopySavedOn(copy("2026-12-04"), "2026-12-06")).toBeNull();
    expect(staleCopySavedOn(copy("2026-12-04"), "2026-12-10")).toBe("2026-12-03");
  });
});

