import type { StoredEntry } from "../application/sync-queue";
import type { LoggedSet } from "../domain/workout";
import { accessToday, addDays } from "../domain/today";
import { parseDayIndex, parseMode } from "./modes";
import type { SnapshotDay, TodaySnapshot } from "./today-snapshot";

// Today without a connection (odd/tasks/e20-offline-today.md S3, S4): the day comes from the phone's
// copy of her week, with what she logged on the phone and has not been sent yet shown over it.

// The day and version the URL asks for (`?dia=N&modo=casa|maquinas`), like Today online: else the
// version she used last, and the next day to do. Only the versions on the phone are offered.
export function chooseOfflineDay(snapshot: TodaySnapshot, params: { dia: string | null; modo: string | null }): SnapshotDay | null {
  const week = snapshot.weeks[parseMode(params.modo) ?? snapshot.environment] ?? snapshot.weeks[snapshot.environment] ?? Object.values(snapshot.weeks)[0];
  if (!week || week.days.length === 0) return null;
  const asked = parseDayIndex(params.dia);
  const next = week.days[0]!.nextDayIndex;
  const day = week.days.find((candidate) => candidate.day.dayIndex === asked) ?? week.days.find((candidate) => candidate.day.dayIndex === next) ?? week.days[0]!;
  return { ...day, versions: day.versions.filter((environment) => snapshot.weeks[environment]) };
}

// The day's sets waiting on the phone, over the ones in the copy (the same set saved again replaces
// it). Their session keeps the day's further sets: the copy may hold a session id never opened.
// A waiting finish shows through the queue's own status, as online.
export function overlayQueue(day: SnapshotDay, entries: readonly StoredEntry[]): SnapshotDay {
  const sets = entries
    .filter((entry): entry is Extract<StoredEntry, { kind: "set" }> => entry.kind === "set" && entry.input.dayId === day.day.id)
    .sort((a, b) => a.seq - b.seq);
  if (sets.length === 0) return day;
  return {
    ...day,
    sessionClientId: sets[sets.length - 1]!.input.sessionClientId,
    exercises: day.exercises.map((exercise) => {
      const waiting = sets.filter((entry) => entry.input.dayExerciseId === exercise.id);
      if (waiting.length === 0) return exercise;
      const bySet = new Map<number, LoggedSet>(exercise.loggedSets.map((set) => [set.setIndex, set]));
      for (const { input } of waiting) {
        bySet.set(input.setIndex, { clientId: input.clientId, dayExerciseId: input.dayExerciseId, setIndex: input.setIndex, ...input.values });
      }
      return { ...exercise, loggedSets: [...bySet.values()].sort((a, b) => a.setIndex - b.setIndex) };
    }),
  };
}

// Where Today from the phone goes instead (odd/tasks/e20-offline-today.md S8): opened directly at
// `/~hoy` while online, to the server's Today, which needs her session, so a copy left after a session
// that ended without signing out is not shown to whoever has the phone. Served by the worker at `/app`
// it stays: there the server could not be reached, and going back would loop.
export function onlineDestination(location: { pathname: string; search: string }, online: boolean): string | null {
  return online && (location.pathname === "/~hoy" || location.pathname === "/~hoy/") ? `/app${location.search}` : null;
}

// The date her copy was saved (YYYY-MM-DD, Mexico City) once her program week it holds is over, so
// Today offline says it may not be this week's routine; null while it lasts. A copy saved before it
// knew its week counts 7 days from the save.
export function staleCopySavedOn(snapshot: TodaySnapshot, today: string): string | null {
  const savedOn = accessToday(new Date(snapshot.savedAt));
  const endsOn = Object.values(snapshot.weeks).find((week) => week?.endsOn)?.endsOn ?? addDays(savedOn, 6);
  return today > endsOn ? savedOn : null;
}
