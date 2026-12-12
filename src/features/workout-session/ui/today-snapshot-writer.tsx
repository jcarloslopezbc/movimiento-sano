"use client";

import { useEffect } from "react";

import { snapshotWriter } from "./offline-snapshot-writer";
import { useOfflineSync } from "./offline-sync";

// Keeps the phone's copy of her week up to date (odd/tasks/e20-offline-today.md S2): when Today
// shows her workout and each time queued sets or a finish reach the server. Best effort: offline,
// signed out or with storage blocked, the copy she has stays as it is.
export function TodaySnapshotWriter({ userId, modo }: { userId: string; modo: string }) {
  const { statuses } = useOfflineSync();
  const saved = Object.values(statuses).filter((status) => status.state === "saved").length;

  // Today shown for her again after a sign-out on this page: her copy is kept up to date again.
  useEffect(() => {
    snapshotWriter.allow(userId);
  }, [userId]);

  useEffect(() => {
    if (!navigator.onLine || typeof indexedDB === "undefined") return;
    void snapshotWriter.refresh({ userId, modo });
  }, [userId, modo, saved]);

  return null;
}
