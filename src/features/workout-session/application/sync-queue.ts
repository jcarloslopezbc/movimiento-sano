import type { SetValues } from "../domain/workout";

// Offline logging (odd/tasks/e5-workout-session.md S5): every set and every finish is stored on the
// phone first and sent from there. Sending is an upsert on the set's client id (and finishing is
// idempotent), so sending an entry twice never duplicates a row.

export type SetEntryInput = { dayId: string; sessionClientId: string; dayExerciseId: string; setIndex: number; clientId: string; values: SetValues };
export type FinishEntryInput = { dayId: string; sessionClientId: string };

// A set is keyed by its client id (saving it again replaces it); a finish by `finish:<session>`.
export type QueueEntry =
  | { kind: "set"; id: string; userId: string; input: SetEntryInput }
  | { kind: "finish"; id: string; userId: string; input: FinishEntryInput };

// `seq` orders the entries: the moment it was (last) stored.
export type StoredEntry = QueueEntry & { seq: number };

export interface QueueStore {
  put(entry: StoredEntry): Promise<void>;
  // Her entries, oldest first.
  list(userId: string): Promise<StoredEntry[]>;
  // Removes the entry only while it is still the stored version `seq`: a set saved again while
  // its previous value was being sent stays queued.
  remove(id: string, seq: number): Promise<void>;
  // Shared phones: anything another user left behind is dropped, never sent under her session.
  removeOthers(userId: string): Promise<void>;
  clear(): Promise<void>;
}

// done: stored on the server. rejected: refused for good (invalid data, no workout today).
// retry: keep it and stop for now (server unavailable, signed out), with what she should know when
// it is up to her (her session ended). A thrown error (no network) counts as a silent retry.
export type SendOutcome = { status: "done" } | { status: "rejected"; message: string } | { status: "retry"; message?: string };

// `waiting`: the entry the flush stopped at, when the server said why.
export type FlushResult = { sent: string[]; rejected: { id: string; message: string }[]; pending: number; waiting?: { id: string; message: string } };

export async function enqueue(store: QueueStore, entry: QueueEntry, now: number): Promise<void> {
  await store.put({ ...entry, seq: now });
}

// A finish goes after every set of its session, also a set edited after she tapped finish.
function sendingOrder(entries: readonly StoredEntry[]): StoredEntry[] {
  const lastSetSeq = new Map<string, number>();
  for (const entry of entries) {
    if (entry.kind === "set") lastSetSeq.set(entry.input.sessionClientId, Math.max(entry.seq, lastSetSeq.get(entry.input.sessionClientId) ?? -Infinity));
  }
  const rank = (entry: StoredEntry) => (entry.kind === "finish" ? Math.max(entry.seq, (lastSetSeq.get(entry.input.sessionClientId) ?? -Infinity) + 0.5) : entry.seq);
  return [...entries].sort((a, b) => rank(a) - rank(b));
}

// Sends her queued entries in order and stops at the first one that cannot go now, so a finish
// never overtakes its sets. Callers run one flush at a time (see the UI's lock).
export async function flushQueue(store: QueueStore, userId: string, send: (entry: StoredEntry) => Promise<SendOutcome>): Promise<FlushResult> {
  await store.removeOthers(userId);
  const result: FlushResult = { sent: [], rejected: [], pending: 0 };
  for (const entry of sendingOrder(await store.list(userId))) {
    let outcome: SendOutcome;
    try {
      outcome = await send(entry);
    } catch {
      outcome = { status: "retry" };
    }
    if (outcome.status === "retry") {
      if (outcome.message) result.waiting = { id: entry.id, message: outcome.message };
      break;
    }
    await store.remove(entry.id, entry.seq);
    if (outcome.status === "done") result.sent.push(entry.id);
    else result.rejected.push({ id: entry.id, message: outcome.message });
  }
  result.pending = (await store.list(userId)).length;
  return result;
}

// Wraps a flush's `send` to keep the entries the server accepted, exactly as they were sent
// (odd/tasks/e20-offline-today.md S2): the phone's copy of her week gets them.
export function recordAccepted(send: (entry: StoredEntry) => Promise<SendOutcome>): { send: (entry: StoredEntry) => Promise<SendOutcome>; accepted: StoredEntry[] } {
  const accepted: StoredEntry[] = [];
  return {
    accepted,
    async send(entry) {
      const outcome = await send(entry);
      if (outcome.status === "done") accepted.push(entry);
      return outcome;
    },
  };
}

