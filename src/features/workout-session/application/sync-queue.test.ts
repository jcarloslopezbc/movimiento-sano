import { describe, expect, it } from "vitest";

import { createMemoryQueueStore } from "../infrastructure/memory-queue-store";
import { enqueue, flushQueue, type QueueEntry, recordAccepted, type SendOutcome, type StoredEntry } from "./sync-queue";

const ME = "user-me";
const OTHER = "user-other";

function set(id: string, overrides: Partial<Extract<QueueEntry, { kind: "set" }>["input"]> = {}, userId = ME) {
  return {
    kind: "set" as const,
    id,
    userId,
    input: { dayId: "day", sessionClientId: "session", dayExerciseId: "exercise", setIndex: 1, clientId: id, values: { weightKg: 40, reps: 10, durationS: null, rpe: null }, ...overrides },
  };
}

function finish(sessionClientId = "session", userId = ME) {
  return { kind: "finish" as const, id: `finish:${sessionClientId}`, userId, input: { dayId: "day", sessionClientId } };
}

function recorder(outcomes: Record<string, SendOutcome | "throw"> = {}) {
  const sent: string[] = [];
  const send = async (entry: QueueEntry): Promise<SendOutcome> => {
    sent.push(entry.id);
    const outcome = outcomes[entry.id] ?? { status: "done" };
    if (outcome === "throw") throw new TypeError("Failed to fetch");
    return outcome;
  };
  return { sent, send };
}

describe("flushQueue", () => {
  it("sends her entries in the order they were stored and removes the sent ones", async () => {
    const store = createMemoryQueueStore();
    await enqueue(store, set("a"), 1);
    await enqueue(store, set("b"), 2);
    const { sent, send } = recorder();
    const result = await flushQueue(store, ME, send);
    expect(sent).toEqual(["a", "b"]);
    expect(result).toEqual({ sent: ["a", "b"], rejected: [], pending: 0 });
    expect(await store.list(ME)).toEqual([]);
  });

  it("stops at the first entry that cannot go now (no network) and keeps it and the rest in order", async () => {
    const store = createMemoryQueueStore();
    await enqueue(store, set("a"), 1);
    await enqueue(store, set("b"), 2);
    await enqueue(store, set("c"), 3);
    const { sent, send } = recorder({ b: "throw" });
    const result = await flushQueue(store, ME, send);
    expect(sent).toEqual(["a", "b"]);
    expect(result).toEqual({ sent: ["a"], rejected: [], pending: 2 });
    expect((await store.list(ME)).map((entry) => entry.id)).toEqual(["b", "c"]);
  });

  it("keeps an entry the server asks to retry (unavailable, signed out)", async () => {
    const store = createMemoryQueueStore();
    await enqueue(store, set("a"), 1);
    const { send } = recorder({ a: { status: "retry" } });
    expect(await flushQueue(store, ME, send)).toEqual({ sent: [], rejected: [], pending: 1 });
  });

  it("reports why an entry has to wait (her session ended) and keeps it", async () => {
    const store = createMemoryQueueStore();
    await enqueue(store, set("a"), 1);
    await enqueue(store, set("b"), 2);
    const { sent, send } = recorder({ a: { status: "retry", message: "Tu sesión terminó. Vuelve a entrar para continuar." } });
    expect(await flushQueue(store, ME, send)).toEqual({
      sent: [],
      rejected: [],
      pending: 2,
      waiting: { id: "a", message: "Tu sesión terminó. Vuelve a entrar para continuar." },
    });
    expect(sent).toEqual(["a"]);
  });

  it("drops an entry the server refuses for good, reports why, and goes on", async () => {
    const store = createMemoryQueueStore();
    await enqueue(store, set("a"), 1);
    await enqueue(store, set("b"), 2);
    const { sent, send } = recorder({ a: { status: "rejected", message: "Revisa los datos de la serie." } });
    const result = await flushQueue(store, ME, send);
    expect(sent).toEqual(["a", "b"]);
    expect(result).toEqual({ sent: ["b"], rejected: [{ id: "a", message: "Revisa los datos de la serie." }], pending: 0 });
  });

  // odd/tasks/e27-strength-launch.md S7: her program was finished while the sets waited on the phone.
  it("drops every entry of a finished program once, so a later flush has nothing to retry", async () => {
    const store = createMemoryQueueStore();
    await enqueue(store, set("a"), 1);
    await enqueue(store, set("b"), 2);
    await enqueue(store, finish(), 3);
    const refused: SendOutcome = { status: "rejected", message: "Si ya terminaste este programa, solo puedes consultarlo." };
    const { sent, send } = recorder({ a: refused, b: refused, "finish:session": refused });
    const first = await flushQueue(store, ME, send);
    expect(first.rejected.map((item) => item.id)).toEqual(["a", "b", "finish:session"]);
    expect(first.pending).toBe(0);
    sent.length = 0;
    expect(await flushQueue(store, ME, send)).toEqual({ sent: [], rejected: [], pending: 0 });
    expect(sent).toEqual([]);
  });

  it("sends the finish of a session after its sets, even a set edited after she finished", async () => {
    const store = createMemoryQueueStore();
    await enqueue(store, set("a"), 1);
    await enqueue(store, finish(), 2);
    await enqueue(store, set("a", { values: { weightKg: 45, reps: 10, durationS: null, rpe: null } }), 3);
    await enqueue(store, set("b"), 4);
    const { sent, send } = recorder();
    await flushQueue(store, ME, send);
    expect(sent).toEqual(["a", "b", "finish:session"]);
  });

  it("stores a set saved again under its client id once, with the latest values", async () => {
    const store = createMemoryQueueStore();
    await enqueue(store, set("a"), 1);
    await enqueue(store, set("a", { values: { weightKg: 45, reps: 8, durationS: null, rpe: null } }), 2);
    const entries = await store.list(ME);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.kind === "set" && entries[0].input.values.weightKg).toBe(45);
  });

  it("keeps a set she saved again while its previous value was on the way, and sends it next time", async () => {
    const store = createMemoryQueueStore();
    await enqueue(store, set("a"), 1);
    const send = async (entry: QueueEntry): Promise<SendOutcome> => {
      if (entry.kind === "set" && entry.input.values.weightKg === 40) {
        await enqueue(store, set("a", { values: { weightKg: 50, reps: 10, durationS: null, rpe: null } }), 2);
      }
      return { status: "done" };
    };
    const first = await flushQueue(store, ME, send);
    expect(first.pending).toBe(1);
    const left = await store.list(ME);
    expect(left[0]?.kind === "set" && left[0].input.values.weightKg).toBe(50);
    expect(await flushQueue(store, ME, send)).toEqual({ sent: ["a"], rejected: [], pending: 0 });
  });

  it("never sends another user's entries and forgets them (shared phones)", async () => {
    const store = createMemoryQueueStore();
    await enqueue(store, set("theirs", {}, OTHER), 1);
    await enqueue(store, set("mine"), 2);
    const { sent, send } = recorder();
    await flushQueue(store, ME, send);
    expect(sent).toEqual(["mine"]);
    expect(await store.list(OTHER)).toEqual([]);
  });
});

// odd/tasks/e20-offline-today.md S2 (review R4-001 of T5): the entries the server accepted, exactly as
// the flush sent them, including one stored after the flush started.
describe("recordAccepted", () => {
  it("keeps the entries the server accepted, not the refused or postponed ones", async () => {
    const store = createMemoryQueueStore();
    const entry = (id: string, seq: number): StoredEntry => ({ kind: "finish", id, userId: "u-1", seq, input: { dayId: "d", sessionClientId: id } });
    await store.put(entry("ok", 1));
    await store.put(entry("refused", 2));
    const { send, accepted } = recordAccepted(async (sent) => (sent.id === "ok" ? { status: "done" } : { status: "rejected", message: "no" }));
    await flushQueue(store, "u-1", send);
    expect(accepted.map((sent) => sent.id)).toEqual(["ok"]);
    expect(accepted[0]!.seq).toBe(1);
  });
});

