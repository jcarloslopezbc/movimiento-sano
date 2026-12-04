import type { QueueStore, StoredEntry } from "../application/sync-queue";

// The offline queue on the phone (odd/tasks/e5-workout-session.md S5): IndexedDB of this origin,
// one object store keyed by entry id. Browser only; wiped on sign-out.

const DB_NAME = "movimiento-sano";
const DB_VERSION = 1;
const STORE = "workout-queue";

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function open(factory: IDBFactory): Promise<IDBDatabase> {
  const req = factory.open(DB_NAME, DB_VERSION);
  req.onupgradeneeded = () => {
    if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: "id" });
  };
  return request(req);
}

async function all(db: IDBDatabase): Promise<StoredEntry[]> {
  const tx = db.transaction(STORE, "readonly");
  const entries = (await request(tx.objectStore(STORE).getAll())) as StoredEntry[];
  await done(tx);
  return entries;
}

export async function deleteOfflineDatabase(factory: IDBFactory = indexedDB): Promise<void> {
  await new Promise<void>((resolve) => {
    const req = factory.deleteDatabase(DB_NAME);
    // Blocked (another tab holds it open): the store is emptied by clear() there; resolve anyway.
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
}

export async function createIndexedDbQueueStore(factory: IDBFactory = indexedDB): Promise<QueueStore> {
  let current: Promise<IDBDatabase> | null = null;
  // Deleting the database (sign-out, in this tab or another) closes this connection; the next
  // operation opens a fresh one instead of failing on the closed one.
  const connection = (): Promise<IDBDatabase> =>
    (current ??= open(factory).then((db) => {
      db.onversionchange = () => {
        db.close();
        current = null;
      };
      return db;
    }));
  await connection();
  return {
    async put(entry) {
      const db = await connection();
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(entry);
      await done(tx);
    },
    async list(userId) {
      const db = await connection();
      return (await all(db)).filter((entry) => entry.userId === userId).sort((a, b) => a.seq - b.seq);
    },
    async remove(id, seq) {
      const db = await connection();
      // Read and delete in one transaction, so a newer version stored meanwhile is never deleted.
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      const stored = (await request(store.get(id))) as StoredEntry | undefined;
      if (stored?.seq === seq) store.delete(id);
      await done(tx);
    },
    async removeOthers(userId) {
      const db = await connection();
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      const entries = (await request(store.getAll())) as StoredEntry[];
      for (const entry of entries) if (entry.userId !== userId) store.delete(entry.id);
      await done(tx);
    },
    async clear() {
      const db = await connection();
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).clear();
      await done(tx);
    },
  };
}
