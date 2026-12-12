import { createIndexedDbSnapshotStore, type SnapshotStore } from "../infrastructure/indexeddb-snapshot-store";
import { createSnapshotWriter } from "./snapshot-writer";
import type { SnapshotWeek, TodaySnapshot } from "./today-snapshot";

// The phone's writer of her week copy (odd/tasks/e20-offline-today.md S2, S8), shared by Today and sign-out.

let store: SnapshotStore<TodaySnapshot> | null = null;

export const snapshotWriter = createSnapshotWriter({
  async fetchWeek(modo) {
    const response = await fetch(`/app/today-snapshot?modo=${encodeURIComponent(modo)}`, { cache: "no-store", redirect: "manual" });
    if (!response.ok) return null;
    return ((await response.json()) as { week: SnapshotWeek | null }).week;
  },
  store: () => (store ??= createIndexedDbSnapshotStore<TodaySnapshot>()),
  now: () => Date.now(),
  settleMs: 15_000,
});
