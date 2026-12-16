import type { StoredEntry } from "../application/sync-queue";
import type { SnapshotStore } from "../infrastructure/indexeddb-snapshot-store";
import { applySent, mergeSnapshot, type SnapshotWeek, type TodaySnapshot } from "./today-snapshot";

// Writes the phone's copy of her week (odd/tasks/e20-offline-today.md S2, S8). One refresh at a
// time; requests made meanwhile collapse into one more run with the latest request. Sign-out stops
// her writes before the database is wiped, so a week read just before can never recreate it. After
// sets are sent, the refresh waits until the sends settle (`settleMs` without another), so a workout
// costs one week read, not one per set (S7, review R4-002).

// `week`: her week Today already loaded (odd/tasks/e22-instant-day-switch.md S4); without it the
// writer asks the server for it.
export type SnapshotRequest = { userId: string; modo: string; week?: SnapshotWeek };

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
  // Entries the server accepted, numbered as they come: a week read that started before them does
  // not hold them, so they are applied again over it (review R4-002 of T5). Pruned by each read.
  let accepted = 0;
  let recent: { at: number; userId: string; sent: StoredEntry[] }[] = [];

  function cancelSettling(): SnapshotRequest | null {
    if (!settling) return null;
    clearTimeout(settling.timer);
    const { request } = settling;
    settling = null;
    return request;
  }

  async function write({ userId, modo, week: loaded }: SnapshotRequest): Promise<void> {
    if (stopped.has(userId)) return;
    const startedAt = accepted;
    const week = loaded ?? (await deps.fetchWeek(modo));
    // Another student signed in on this phone meanwhile: her week is not stored under this page's user.
    if (!week || week.days.some((day) => day.userId !== userId)) return;
    // She started signing out while the week was on its way.
    if (stopped.has(userId)) return;
    const since = recent.filter((record) => record.at > startedAt && record.userId === userId).flatMap((record) => record.sent);
    await deps.store().update(userId, (previous) => {
      const merged = mergeSnapshot(previous, userId, week, deps.now());
      return since.length > 0 ? applySent(merged, since) : merged;
    });
    recent = recent.filter((record) => record.at > startedAt);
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
      recent.push({ at: ++accepted, userId, sent });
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
      recent = recent.filter((record) => record.userId !== userId);
      if (settling?.request.userId === userId) cancelSettling();
    },
    // Today shown again for her (signed in again): her copy is kept up to date again.
    allow: (userId: string) => void stopped.delete(userId),
  };
}
