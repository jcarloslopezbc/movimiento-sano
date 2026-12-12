import type { StoredEntry } from "../application/sync-queue";
import type { SnapshotStore } from "../infrastructure/indexeddb-snapshot-store";
import { applySent, mergeSnapshot, type SnapshotWeek, type TodaySnapshot } from "./today-snapshot";

// Writes the phone's copy of her week (odd/tasks/e20-offline-today.md S2, S8). One refresh at a
// time; requests made meanwhile collapse into one more run with the latest request. Sign-out stops
// her writes before the database is wiped, so a week read just before can never recreate it. After
// sets are sent, the refresh waits until the sends settle (`settleMs` without another), so a workout
// costs one week read, not one per set (S7, review R4-002).

export type SnapshotRequest = { userId: string; modo: string };

export function createSnapshotWriter(deps: {
  fetchWeek: (modo: string) => Promise<SnapshotWeek | null>;
  store: () => SnapshotStore<TodaySnapshot>;
  now: () => number;
  settleMs: number;
}) {
  const stopped = new Set<string>();
  let running: Promise<void> | null = null;
  let next: SnapshotRequest | null = null;
  let settling: { request: SnapshotRequest; timer: ReturnType<typeof setTimeout> } | null = null;

  function cancelSettling(): SnapshotRequest | null {
    if (!settling) return null;
    clearTimeout(settling.timer);
    const { request } = settling;
    settling = null;
    return request;
  }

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
    // Sets were sent: refresh once no other send came for `settleMs`. A refresh waiting for another
    // version (or student) runs now instead of being replaced (review R4-001).
    settle(request: SnapshotRequest) {
      const waiting = cancelSettling();
      if (waiting && (waiting.userId !== request.userId || waiting.modo !== request.modo)) void refresh(waiting);
      settling = { request, timer: setTimeout(() => void refresh(cancelSettling() ?? request), deps.settleMs) };
    },
    // The server accepted these entries: they go into her copy now, with no week read (review R3-001).
    async recordSent(userId: string, sent: StoredEntry[]) {
      if (stopped.has(userId) || sent.length === 0) return;
      await deps
        .store()
        .update(userId, (previous) => (previous ? applySent(previous, sent) : null))
        .catch(() => undefined);
    },
    // She leaves Today: the refresh waiting to settle runs now.
    flushSettling() {
      const request = cancelSettling();
      if (request) void refresh(request);
    },
    // Sign-out: no more writes for her, including one already waiting for its week or to settle.
    stop(userId: string) {
      stopped.add(userId);
      if (settling?.request.userId === userId) cancelSettling();
    },
    // Today shown again for her (signed in again): her copy is kept up to date again.
    allow: (userId: string) => void stopped.delete(userId),
  };
}
