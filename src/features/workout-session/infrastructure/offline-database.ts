// The phone's offline database (IndexedDB of this origin), browser only: the workout queue
// (odd/tasks/e5-workout-session.md S5) and the copy of her week for Today offline
// (odd/tasks/e20-offline-today.md S2). The whole database is deleted on sign-out.

const DB_NAME = "movimiento-sano";
// 1: workout-queue. 2: today-snapshot.
const DB_VERSION = 2;
export const QUEUE_STORE = "workout-queue";
export const SNAPSHOT_STORE = "today-snapshot";

export function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

// `blocked`: set while another tab keeps an older version open and the upgrade waits for it to close.
export function openOfflineDatabase(factory: IDBFactory, blocked?: Flag): Promise<IDBDatabase> {
  const req = factory.open(DB_NAME, DB_VERSION);
  req.onblocked = () => blocked?.set();
  // Each store is created when missing, so a phone on version 1 keeps its queued entries.
  req.onupgradeneeded = () => {
    const db = req.result;
    if (!db.objectStoreNames.contains(QUEUE_STORE)) db.createObjectStore(QUEUE_STORE, { keyPath: "id" });
    if (!db.objectStoreNames.contains(SNAPSHOT_STORE)) db.createObjectStore(SNAPSHOT_STORE, { keyPath: "userId" });
  };
  return request(req).finally(() => blocked?.clear());
}

// A state of the phone's database the page shows, with listeners told on every change.
export type Flag = ReturnType<typeof createFlag>;
export function createFlag() {
  let value = false;
  const listeners = new Set<() => void>();
  const change = (next: boolean) => {
    if (value === next) return;
    value = next;
    for (const listener of listeners) listener();
  };
  return {
    isSet: () => value,
    set: () => change(true),
    clear: () => change(false),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

// This page runs an older version of the app than the phone's database (another tab, after a
// deploy, upgraded it): it can no longer store anything there until it reloads.
export function createOutdatedSignal() {
  const flag = createFlag();
  return { isOutdated: flag.isSet, mark: flag.set, subscribe: flag.subscribe };
}

export const appOutdated = createOutdatedSignal();

// Another tab keeps an older version of the database open, so this page's upgrade waits until that
// tab closes (odd/tasks/e20-offline-today.md L26); everything stored meanwhile goes on afterwards.
export const appBlocked = createFlag();

// A connection that reopens after the database is deleted or upgraded elsewhere (sign-out or a
// newer version in another tab closes it), instead of failing on the closed one. An upgrade to a
// version this code does not know, or a database already newer, marks the app outdated.
export function offlineConnection(factory: IDBFactory, outdated = appOutdated, blocked: Flag = appBlocked): () => Promise<IDBDatabase> {
  let current: Promise<IDBDatabase> | null = null;
  return () =>
    (current ??= openOfflineDatabase(factory, blocked).then(
      (db) => {
        db.onversionchange = (event) => {
          db.close();
          current = null;
          if (event.newVersion !== null && event.newVersion > DB_VERSION) outdated.mark();
        };
        return db;
      },
      (error: unknown) => {
        current = null;
        if (error instanceof DOMException && error.name === "VersionError") outdated.mark();
        throw error;
      },
    ));
}

export async function deleteOfflineDatabase(factory: IDBFactory = indexedDB): Promise<void> {
  await new Promise<void>((resolve) => {
    const req = factory.deleteDatabase(DB_NAME);
    // Blocked (another tab holds it open): the store is emptied by clear() there; resolve anyway.
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
}
