import type { QueueStore, StoredEntry } from "../application/sync-queue";

// In-memory queue: tests, and the fallback when the browser offers no IndexedDB (some private
// modes). It keeps the sets while the page is open, not across reloads.
export function createMemoryQueueStore(): QueueStore {
  const entries = new Map<string, StoredEntry>();
  return {
    async put(entry) {
      entries.set(entry.id, structuredClone(entry));
    },
    async list(userId) {
      return [...entries.values()].filter((entry) => entry.userId === userId).sort((a, b) => a.seq - b.seq).map((entry) => structuredClone(entry));
    },
    async remove(id, seq) {
      if (entries.get(id)?.seq === seq) entries.delete(id);
    },
    async removeOthers(userId) {
      for (const [id, entry] of entries) if (entry.userId !== userId) entries.delete(id);
    },
    async clear() {
      entries.clear();
    },
  };
}
