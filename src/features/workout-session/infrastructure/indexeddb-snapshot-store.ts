import { done, offlineConnection, request, SNAPSHOT_STORE as STORE } from "./offline-database";

// The copy of her week on the phone (odd/tasks/e20-offline-today.md S2, S8): one record per user in
// the offline database. Saving keeps only her record, so a shared phone never holds another
// student's week; sign-out deletes the whole database.

export type SnapshotRecord = { userId: string; savedAt: number };

export type SnapshotStore<T extends SnapshotRecord> = {
  // Writes her record from the one stored (null without one; `next` returning null writes nothing) and
  // drops every other user's, in one transaction.
  update(userId: string, next: (previous: T | null) => T | null): Promise<void>;
  // Her record; with no user (offline, not known), the newest one.
  read(userId: string | null): Promise<T | null>;
};

// Her own record when she is known; offline, the user is not known and the phone keeps only the last
// signed-in student's record (others are dropped on save), the newest if more were ever left.
export function pickRecord<T extends SnapshotRecord>(records: T[], userId: string | null): T | null {
  if (userId !== null) return records.find((record) => record.userId === userId) ?? null;
  return [...records].sort((a, b) => b.savedAt - a.savedAt)[0] ?? null;
}

export function createIndexedDbSnapshotStore<T extends SnapshotRecord>(factory: IDBFactory = indexedDB): SnapshotStore<T> {
  const connection = offlineConnection(factory);
  return {
    async update(userId, next) {
      const db = await connection();
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      const records = (await request(store.getAll())) as T[];
      for (const record of records) if (record.userId !== userId) store.delete(record.userId);
      const record = next(records.find((candidate) => candidate.userId === userId) ?? null);
      if (record) store.put(record);
      await done(tx);
    },
    async read(userId) {
      const db = await connection();
      const tx = db.transaction(STORE, "readonly");
      const records = (await request(tx.objectStore(STORE).getAll())) as T[];
      await done(tx);
      return pickRecord(records, userId);
    },
  };
}
