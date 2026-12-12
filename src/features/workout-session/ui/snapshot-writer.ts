import type { SnapshotStore } from "../infrastructure/indexeddb-snapshot-store";
import { mergeSnapshot, type SnapshotWeek, type TodaySnapshot } from "./today-snapshot";

// Writes the phone's copy of her week (odd/tasks/e20-offline-today.md S2, S8). One refresh at a
// time; requests made meanwhile collapse into one more run with the latest request. Sign-out stops
// her writes before the database is wiped, so a week read just before can never recreate it.

export type SnapshotRequest = { userId: string; modo: string };

export function createSnapshotWriter(deps: { fetchWeek: (modo: string) => Promise<SnapshotWeek | null>; store: () => SnapshotStore<TodaySnapshot>; now: () => number }) {
  const stopped = new Set<string>();
  let running: Promise<void> | null = null;
  let next: SnapshotRequest | null = null;

  async function write({ userId, modo }: SnapshotRequest): Promise<void> {
    if (stopped.has(userId)) return;
    const week = await deps.fetchWeek(modo);
    // Another student signed in on this phone meanwhile: her week is not stored under this page's user.
    if (!week || week.days.some((day) => day.userId !== userId)) return;
    // She started signing out while the week was on its way.
    if (stopped.has(userId)) return;
    await deps.store().update(userId, (previous) => mergeSnapshot(previous, userId, week, deps.now()));
  }

  function refresh(request: SnapshotRequest): Promise<void> {
    next = request;
    running ??= (async () => {
      while (next) {
        const current = next;
        next = null;
        await write(current).catch(() => undefined);
      }
    })().finally(() => {
      running = null;
      // A request made after the loop's last check and before this point.
      if (next) void refresh(next);
    });
    return running;
  }

  return {
    refresh,
    // Sign-out: no more writes for her, including one already waiting for its week.
    stop: (userId: string) => void stopped.add(userId),
    // Today shown again for her (signed in again): her copy is kept up to date again.
    allow: (userId: string) => void stopped.delete(userId),
  };
}
