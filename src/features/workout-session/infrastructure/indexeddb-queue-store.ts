import type { QueueStore, StoredEntry } from "../application/sync-queue";
import { done, offlineConnection, QUEUE_STORE as STORE, request } from "./offline-database";

export { deleteOfflineDatabase } from "./offline-database";

// The offline queue on the phone (odd/tasks/e5-workout-session.md S5): one object store of the
// offline database, keyed by entry id. Browser only; wiped on sign-out.

async function all(db: IDBDatabase): Promise<StoredEntry[]> {
  const tx = db.transaction(STORE, "readonly");
  const entries = (await request(tx.objectStore(STORE).getAll())) as StoredEntry[];
  await done(tx);
  return entries;
}

export async function createIndexedDbQueueStore(factory: IDBFactory = indexedDB): Promise<QueueStore> {
  const connection = offlineConnection(factory);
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
