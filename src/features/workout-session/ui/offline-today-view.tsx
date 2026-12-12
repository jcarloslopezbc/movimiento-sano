"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

import { OfflineMessage } from "@/shared/ui/offline-message";
import { ReloadWhenOnline } from "@/shared/ui/reload-when-online";

import type { StoredEntry } from "../application/sync-queue";
import { createIndexedDbQueueStore } from "../infrastructure/indexeddb-queue-store";
import { createIndexedDbSnapshotStore } from "../infrastructure/indexeddb-snapshot-store";
import { OfflineSyncProvider } from "./offline-sync";
import { accessToday } from "../domain/today";
import { chooseOfflineDay, onlineDestination, overlayQueue, staleCopySavedOn } from "./offline-today";
import type { TodaySnapshot } from "./today-snapshot";
import { useUnsavedSetCount } from "./unsaved-sets";
import { WorkoutScreen } from "./workout-screen";

// Today from the phone (odd/tasks/e20-offline-today.md S3, S4, S6): the copy of her week with the
// sets waiting on the phone over it. The user is not known offline: the copy is the last signed-in
// student's, the only one the phone keeps (S8). Choosing another day or version stays on this page.

const SAVED_ON = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", timeZone: "UTC" });

type Loaded = { status: "loading" } | { status: "none" } | { status: "ready"; snapshot: TodaySnapshot; entries: StoredEntry[] };

// Choosing a day here changes the URL without a navigation; this event tells the page.
const URL_CHANGED = "offline-today:url";

function subscribeUrl(onChange: () => void): () => void {
  window.addEventListener("popstate", onChange);
  window.addEventListener(URL_CHANGED, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(URL_CHANGED, onChange);
  };
}

async function load(): Promise<Loaded> {
  if (typeof indexedDB === "undefined") return { status: "none" };
  const snapshot = await createIndexedDbSnapshotStore<TodaySnapshot>().read(null);
  if (!snapshot) return { status: "none" };
  const entries = await (await createIndexedDbQueueStore()).list(snapshot.userId);
  return { status: "ready", snapshot, entries };
}

// The day and version links point at Today (`/app?dia=N&modo=…`): offline they switch the day here.
function onClickCapture(event: React.MouseEvent) {
  const link = (event.target as Element).closest("a");
  if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey) return;
  const url = new URL(link.href, window.location.href);
  if (url.origin !== window.location.origin || url.pathname !== "/app") return;
  event.preventDefault();
  window.history.pushState(null, "", `${url.pathname}${url.search}`);
  window.dispatchEvent(new Event(URL_CHANGED));
}

export function OfflineToday() {
  const search = useSyncExternalStore(subscribeUrl, () => window.location.search, () => "");
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  const unsaved = useUnsavedSetCount();

  // Read again for each day shown, so sets logged on another day show when she returns to it.
  useEffect(() => {
    // Opened directly while online: the server's Today, which needs her session (S8). Nothing of the
    // copy is read or shown on the way.
    const destination = onlineDestination(window.location, navigator.onLine);
    if (destination) {
      window.location.replace(destination);
      return;
    }
    let current = true;
    load().then(
      (next) => current && setLoaded(next),
      () => current && setLoaded({ status: "none" }),
    );
    return () => {
      current = false;
    };
  }, [search]);

  const query = new URLSearchParams(search);
  const params = { dia: query.get("dia"), modo: query.get("modo") };
  // Back online: the server's Today for the same day, once the sets she typed are saved (S7).
  const reload = <ReloadWhenOnline pending={unsaved} waitingNotice="Volvió la conexión. Guarda tus series y la página se actualizará." />;
  if (loaded.status === "loading") return <p className="pt-8 text-center text-muted-foreground">Cargando tu rutina…</p>;
  if (loaded.status === "none") return <OfflineMessage>{reload}</OfflineMessage>;
  const chosen = chooseOfflineDay(loaded.snapshot, params);
  if (!chosen) return <OfflineMessage>{reload}</OfflineMessage>;
  const day = overlayQueue(chosen, loaded.entries);
  const savedOn = staleCopySavedOn(loaded.snapshot, accessToday());
  return (
    <div onClickCapture={onClickCapture} className="flex flex-col gap-4">
      {reload}
      {savedOn ? (
        <p role="note" className="mt-4 rounded-xl bg-warning p-3 text-sm font-semibold text-warning-foreground">
          Esta es tu rutina guardada el {SAVED_ON.format(new Date(`${savedOn}T00:00:00Z`))}. Conéctate para ver la de esta semana.
        </p>
      ) : null}
      <OfflineSyncProvider userId={loaded.snapshot.userId}>
        {/* A day or version keeps its own rows: switching remounts them, like navigating online. */}
        <WorkoutScreen key={`${day.environment}:${day.day.id}`} today={day} />
      </OfflineSyncProvider>
    </div>
  );
}
