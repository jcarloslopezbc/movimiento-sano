import { useSyncExternalStore } from "react";

// The set rows she typed into and has not saved yet, on this page: Today offline waits for them
// before it reloads into the server's Today when the connection returns (odd/tasks/e20-offline-today.md S7).
export function createUnsavedSets() {
  const rows = new Set<string>();
  const listeners = new Set<() => void>();
  return {
    mark(key: string, unsaved: boolean) {
      const had = rows.has(key);
      if (unsaved) rows.add(key);
      else rows.delete(key);
      if (had !== unsaved) for (const listener of listeners) listener();
    },
    count: () => rows.size,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export const unsavedSets = createUnsavedSets();

export function useUnsavedSetCount(): number {
  return useSyncExternalStore(unsavedSets.subscribe, unsavedSets.count, () => 0);
}
