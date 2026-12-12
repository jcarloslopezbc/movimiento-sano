"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { enqueue, type FinishEntryInput, type FlushResult, flushQueue, type QueueEntry, type QueueStore, recordAccepted, type SendOutcome, type SetEntryInput } from "../application/sync-queue";
import { createIndexedDbQueueStore, deleteOfflineDatabase } from "../infrastructure/indexeddb-queue-store";
import { createMemoryQueueStore } from "../infrastructure/memory-queue-store";
import { snapshotWriter } from "./offline-snapshot-writer";
import { PHONE_STORAGE_FAILED, SESSION_ENDED } from "./session-messages";
import { finishSessionAction, saveSetAction } from "./workout-actions";

// Offline logging on the Today screen (odd/tasks/e5-workout-session.md S5): every set and the
// finish go to the phone's queue first and are sent from it, in order, one flush at a time (also
// across tabs). Sending runs on save, on reconnect, when the screen comes back and every 15 s
// while something is waiting.

export type EntryStatus = { state: "queued" } | { state: "saved" } | { state: "error"; message: string };
export type SaveOutcome = EntryStatus;

type OfflineSync = {
  online: boolean;
  pending: number;
  // Why the queue is stuck when only she can unblock it (her session ended); null otherwise.
  notice: string | null;
  statuses: Readonly<Record<string, EntryStatus>>;
  saveSet: (input: SetEntryInput) => Promise<SaveOutcome>;
  finish: (input: FinishEntryInput) => Promise<SaveOutcome>;
};

const OfflineSyncContext = createContext<OfflineSync | null>(null);

const LOCK = "movimiento-sano-workout-sync";
const RETRY_MS = 15_000;

// The flush that is running now, so sign-out can let it finish first.
let activeFlush: (() => Promise<unknown>) | null = null;

let localChain: Promise<unknown> = Promise.resolve();
function withLock<T>(task: () => Promise<T>): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.locks) return navigator.locks.request(LOCK, task) as Promise<T>;
  // No Web Locks: one flush at a time in this tab.
  const run = localChain.then(task, task);
  localChain = run.catch(() => undefined);
  return run;
}

function subscribeOnline(onChange: () => void): () => void {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

async function openStore(): Promise<QueueStore> {
  try {
    return await createIndexedDbQueueStore();
  } catch {
    return createMemoryQueueStore();
  }
}

function toOutcome(result: { status: string; message?: string; retry?: boolean; signedOut?: boolean }): SendOutcome {
  if (result.status === "saved" || result.status === "finished") return { status: "done" };
  // A server hiccup retries silently; an ended session needs her, so its message is shown.
  if (result.retry) return result.signedOut ? { status: "retry", message: result.message } : { status: "retry" };
  return { status: "rejected", message: result.message ?? "No pudimos guardar." };
}

// With her session cookie gone, the proxy answers the action with a redirect to the login page, so
// the call throws like a lost connection. Online, a read-only probe tells the two apart: /app
// redirects only when she is signed out.
async function sessionEnded(): Promise<boolean> {
  if (!navigator.onLine) return false;
  try {
    const response = await fetch("/app", { method: "HEAD", redirect: "manual", cache: "no-store" });
    return response.type === "opaqueredirect" || (response.status >= 300 && response.status < 400);
  } catch {
    return false;
  }
}

function send(userId: string) {
  return async (entry: QueueEntry): Promise<SendOutcome> => {
    try {
      return entry.kind === "set" ? toOutcome(await saveSetAction({ ...entry.input, userId })) : toOutcome(await finishSessionAction({ ...entry.input, userId }));
    } catch (error) {
      if (await sessionEnded()) return { status: "retry", message: SESSION_ENDED };
      throw error;
    }
  };
}

export function OfflineSyncProvider({ userId, children }: { userId: string; children: React.ReactNode }) {
  const router = useRouter();
  const store = useRef<Promise<QueueStore> | null>(null);
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const [pending, setPending] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [statuses, setStatuses] = useState<Record<string, EntryStatus>>({});

  const getStore = useCallback(() => (store.current ??= openStore()), []);

  const flush = useCallback(async (): Promise<FlushResult> => {
    const run = async () => {
      const queue = await getStore();
      const sending = recordAccepted(send(userId));
      const result = await flushQueue(queue, userId, sending.send);
      // What the server accepted goes into the phone's copy of her week (odd/tasks/e20-offline-today.md S2).
      if (sending.accepted.length > 0) void snapshotWriter.recordSent(userId, sending.accepted);
      const waiting = await queue.list(userId);
      setPending(result.pending);
      setNotice(result.waiting?.message ?? null);
      setStatuses((current) => {
        const next = { ...current };
        for (const id of result.sent) next[id] = { state: "saved" };
        for (const { id, message } of result.rejected) next[id] = { state: "error", message };
        for (const entry of waiting) next[entry.id] = { state: "queued" };
        return next;
      });
      return result;
    };
    const task = () => withLock(run);
    activeFlush = task;
    return task();
  }, [getStore, userId]);

  useEffect(() => {
    // Sets left from an earlier visit: once sent, reload the screen so it shows them.
    void flush().then((result) => {
      if (result.sent.length > 0) router.refresh();
    });
    const goOnline = () => void flush();
    const onVisible = () => {
      if (document.visibilityState === "visible") void flush();
    };
    window.addEventListener("online", goOnline);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("online", goOnline);
      document.removeEventListener("visibilitychange", onVisible);
      activeFlush = null;
    };
  }, [flush, router]);

  useEffect(() => {
    // Signed out: retrying every 15 s cannot help; reconnecting or coming back to the screen still flushes.
    if (pending === 0 || !online || notice) return;
    const id = window.setInterval(() => void flush(), RETRY_MS);
    return () => window.clearInterval(id);
  }, [pending, online, notice, flush]);

  const submit = useCallback(
    async (entry: QueueEntry): Promise<SaveOutcome> => {
      // Stored on the phone first: if anything below fails, the entry is still there. If the phone
      // refuses it (an older version of the app, odd/tasks/e20-offline-today.md L25), she is told.
      try {
        await enqueue(await getStore(), entry, Date.now());
      } catch {
        const status = { state: "error", message: PHONE_STORAGE_FAILED } as const;
        setStatuses((current) => ({ ...current, [entry.id]: status }));
        return status;
      }
      setStatuses((current) => ({ ...current, [entry.id]: { state: "queued" } }));
      const result = await flush();
      const rejected = result.rejected.find((item) => item.id === entry.id);
      if (rejected) return { state: "error", message: rejected.message };
      const waiting = await (await getStore()).list(userId);
      return waiting.some((item) => item.id === entry.id) ? { state: "queued" } : { state: "saved" };
    },
    [flush, getStore, userId],
  );

  const saveSet = useCallback((input: SetEntryInput) => submit({ kind: "set", id: input.clientId, userId, input }), [submit, userId]);
  const finish = useCallback((input: FinishEntryInput) => submit({ kind: "finish", id: `finish:${input.sessionClientId}`, userId, input }), [submit, userId]);

  const value = useMemo(() => ({ online, pending, notice, statuses, saveSet, finish }), [online, pending, notice, statuses, saveSet, finish]);
  return <OfflineSyncContext.Provider value={value}>{children}</OfflineSyncContext.Provider>;
}

export function useOfflineSync(): OfflineSync {
  const sync = useContext(OfflineSyncContext);
  if (!sync) throw new Error("useOfflineSync needs an OfflineSyncProvider");
  return sync;
}

// Sign-out on a shared phone: one last flush sends what can go (up to 3 s), then the queue and the
// copy of her week are wiped.
// Away from the Today screen (no provider mounted) her own queue is flushed directly.
export async function wipeOfflineData(userId: string): Promise<void> {
  // No copy of her week may be written from here on, even one already on its way (odd/tasks/e20-offline-today.md S8).
  snapshotWriter.stop(userId);
  const flush = activeFlush ?? (() => withLock(async () => flushQueue(await openStore(), userId, send(userId))));
  await Promise.race([flush().catch(() => undefined), new Promise((resolve) => setTimeout(resolve, 3000))]);
  if (typeof indexedDB !== "undefined") await deleteOfflineDatabase();
}
