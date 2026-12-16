"use client";

import { useEffect, useMemo } from "react";

import { snapshotWriter } from "./offline-snapshot-writer";
import { useOfflineSync } from "./offline-sync";
import type { Environment } from "../domain/workout";
import { MODE_BY_ENVIRONMENT } from "./modes";
import type { TodayPage } from "./today-data";
import { useStreamedWeek } from "./today-days-view";
import { toSnapshotWeek } from "./today-snapshot";

// Keeps the phone's copy of her week up to date (odd/tasks/e20-offline-today.md S2, S7): with the week
// Today loaded when it shows her workout (odd/tasks/e22-instant-day-switch.md S4), and once the sets
// or the finish she sends settle (or when she leaves Today first), read from the server again. Best
// effort: offline, signed out or with storage blocked, the copy she has stays as it is.
export function TodaySnapshotWriter({ userId, environment, pages }: { userId: string; environment: Environment; pages: Promise<Extract<TodayPage, { status: "ready" }>[]> }) {
  const modo = MODE_BY_ENVIRONMENT[environment];
  const streamed = useStreamedWeek(pages);
  const week = useMemo(() => (streamed && streamed.length > 0 ? toSnapshotWeek(environment, streamed) : null), [environment, streamed]);
  const { statuses } = useOfflineSync();
  const saved = Object.values(statuses).filter((status) => status.state === "saved").length;

  // Today shown for her again after a sign-out on this page: her copy is kept up to date again.
  useEffect(() => {
    snapshotWriter.allow(userId);
  }, [userId]);

  useEffect(() => {
    if (!week || typeof indexedDB === "undefined") return;
    void snapshotWriter.refresh({ userId, modo, week });
  }, [userId, modo, week]);

  useEffect(() => {
    if (saved === 0 || typeof indexedDB === "undefined") return;
    snapshotWriter.settle({ userId, modo });
  }, [userId, modo, saved]);

  // Leaving Today: what she sent is in the copy before she can lose the connection elsewhere.
  useEffect(() => () => snapshotWriter.flushSettling(), []);

  return null;
}
