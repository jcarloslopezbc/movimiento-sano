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

export function openOfflineDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  const req = factory.open(DB_NAME, DB_VERSION);
  // Each store is created when missing, so a phone on version 1 keeps its queued entries.
  req.onupgradeneeded = () => {
    const db = req.result;
    if (!db.objectStoreNames.contains(QUEUE_STORE)) db.createObjectStore(QUEUE_STORE, { keyPath: "id" });
    if (!db.objectStoreNames.contains(SNAPSHOT_STORE)) db.createObjectStore(SNAPSHOT_STORE, { keyPath: "userId" });
  };
  return request(req);
}

// A connection that reopens after the database is deleted or upgraded elsewhere (sign-out or a
// newer version in another tab closes it), instead of failing on the closed one.
export function offlineConnection(factory: IDBFactory): () => Promise<IDBDatabase> {
  let current: Promise<IDBDatabase> | null = null;
  return () =>
    (current ??= openOfflineDatabase(factory).then(
      (db) => {
        db.onversionchange = () => {
          db.close();
          current = null;
        };
        return db;
      },
      (error: unknown) => {
        current = null;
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
