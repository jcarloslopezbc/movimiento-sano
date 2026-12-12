"use client";

import { useEffect } from "react";

import { createIndexedDbSnapshotStore } from "../infrastructure/indexeddb-snapshot-store";
import { useOfflineSync } from "./offline-sync";
import { mergeSnapshot, type SnapshotWeek, type TodaySnapshot } from "./today-snapshot";

// Keeps the phone's copy of her week up to date (odd/tasks/e20-offline-today.md S2): when Today
// shows her workout and each time queued sets or a finish reach the server. Best effort: offline,
// signed out or with storage blocked, the copy she has stays as it is.

let running: Promise<void> | null = null;
let next: { userId: string; modo: string } | null = null;

async function write({ userId, modo }: { userId: string; modo: string }): Promise<void> {
  const response = await fetch(`/app/today-snapshot?modo=${encodeURIComponent(modo)}`, { cache: "no-store", redirect: "manual" });
  if (!response.ok) return;
  const { week } = (await response.json()) as { week: SnapshotWeek | null };
  // Another student signed in on this phone meanwhile: her week is not stored under this page's user.
  if (!week || week.days.some((day) => day.userId !== userId)) return;
  await createIndexedDbSnapshotStore<TodaySnapshot>().update(userId, (previous) => mergeSnapshot(previous, userId, week, Date.now()));
}

// One refresh at a time; requests made meanwhile collapse into one more run with the latest request.
function refresh(request: { userId: string; modo: string }): Promise<void> {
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

export function TodaySnapshotWriter({ userId, modo }: { userId: string; modo: string }) {
  const { statuses } = useOfflineSync();
  const saved = Object.values(statuses).filter((status) => status.state === "saved").length;

  useEffect(() => {
    if (!navigator.onLine || typeof indexedDB === "undefined") return;
    void refresh({ userId, modo });
  }, [userId, modo, saved]);

  return null;
}
