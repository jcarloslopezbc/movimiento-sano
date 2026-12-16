import { afterEach, describe, expect, it, vi } from "vitest";

import type { SnapshotStore } from "../infrastructure/indexeddb-snapshot-store";
import { createSnapshotWriter } from "./snapshot-writer";
import type { SnapshotWeek, TodaySnapshot } from "./today-snapshot";

function week(userId: string): SnapshotWeek {
  return { environment: "home", blockPosition: 1, weekInBlock: 1, days: [{ userId } as SnapshotWeek["days"][number]] };
}

function setup() {
  const pending: ((week: SnapshotWeek | null) => void)[] = [];
  const fetchWeek = vi.fn(() => new Promise<SnapshotWeek | null>((resolve) => pending.push(resolve)));
  const update = vi.fn<SnapshotStore<TodaySnapshot>["update"]>(async () => undefined);
  const writer = createSnapshotWriter({ fetchWeek, store: () => ({ update, read: vi.fn() }), now: () => 100, settleMs: 10_000 });
  return { writer, fetchWeek, update, pending };
}

// odd/tasks/e20-offline-today.md S2, S8.
describe("createSnapshotWriter", () => {
  it("stores her week merged into her record", async () => {
    const { writer, update, pending } = setup();
    const done = writer.refresh({ userId: "u-1", modo: "casa" });
    pending[0]!(week("u-1"));
    await done;

    expect(update).toHaveBeenCalledTimes(1);
    const [userId, next] = update.mock.calls[0]!;
    expect(userId).toBe("u-1");
    expect(next(null)).toMatchObject({ userId: "u-1", savedAt: 100, weeks: { home: week("u-1") } });
  });

  // odd/tasks/e22-instant-day-switch.md S4: Today already loaded her week; the copy is written from it.
  it("stores the week Today loaded without asking the server for it", async () => {
    const { writer, fetchWeek, update } = setup();
    await writer.refresh({ userId: "u-1", modo: "casa", week: week("u-1") });

    expect(fetchWeek).not.toHaveBeenCalled();
    expect(update.mock.calls[0]![1](null)).toMatchObject({ userId: "u-1", weeks: { home: week("u-1") } });
  });

  it("does not store a week Today loaded for another student", async () => {
    const { writer, update } = setup();
    await writer.refresh({ userId: "u-1", modo: "casa", week: week("u-2") });

    expect(update).not.toHaveBeenCalled();
  });

  it("never writes a week that arrives after she started signing out", async () => {
    const { writer, update, pending } = setup();
    const done = writer.refresh({ userId: "u-1", modo: "casa" });
    writer.stop("u-1");
    pending[0]!(week("u-1"));
    await done;
    expect(update).not.toHaveBeenCalled();
  });

  it("asks for nothing once she signed out, until Today is shown for her again", async () => {
    const { writer, fetchWeek, update, pending } = setup();
    writer.stop("u-1");
    await writer.refresh({ userId: "u-1", modo: "casa" });
    expect(fetchWeek).not.toHaveBeenCalled();

    writer.allow("u-1");
    const done = writer.refresh({ userId: "u-1", modo: "casa" });
    pending[0]!(week("u-1"));
    await done;
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("ignores a week of another student signed in on the phone meanwhile, and no week at all", async () => {
    const { writer, update, pending } = setup();
    const done = writer.refresh({ userId: "u-1", modo: "casa" });
    pending[0]!(week("u-2"));
    await done;
    const empty = writer.refresh({ userId: "u-1", modo: "casa" });
    pending[1]!(null);
    await empty;
    expect(update).not.toHaveBeenCalled();
  });

  it("runs one refresh at a time and collapses the requests made meanwhile into one, with the latest", async () => {
    const { writer, fetchWeek, pending } = setup();
    const first = writer.refresh({ userId: "u-1", modo: "casa" });
    void writer.refresh({ userId: "u-1", modo: "casa" });
    void writer.refresh({ userId: "u-1", modo: "maquinas" });
    expect(fetchWeek).toHaveBeenCalledTimes(1);
    pending[0]!(week("u-1"));
    await vi.waitFor(() => expect(fetchWeek).toHaveBeenCalledTimes(2));
    expect(fetchWeek).toHaveBeenLastCalledWith("maquinas");
    pending[1]!(week("u-1"));
    await first;
  });

  it("keeps going after a failed refresh", async () => {
    const { writer, fetchWeek, update, pending } = setup();
    fetchWeek.mockRejectedValueOnce(new Error("offline"));
    await writer.refresh({ userId: "u-1", modo: "casa" });
    const done = writer.refresh({ userId: "u-1", modo: "casa" });
    pending[0]!(week("u-1"));
    await done;
    expect(update).toHaveBeenCalledTimes(1);
  });

  // Review R4-002: the sets she sends during a workout lead to one week read once she pauses, not one per set.
  describe("after sets are sent", () => {
    afterEach(() => vi.useRealTimers());

    it("reads the week once when the sends settle", async () => {
      vi.useFakeTimers();
      const { writer, fetchWeek } = setup();
      writer.settle({ userId: "u-1", modo: "casa" });
      await vi.advanceTimersByTimeAsync(5_000);
      writer.settle({ userId: "u-1", modo: "casa" });
      await vi.advanceTimersByTimeAsync(9_999);
      expect(fetchWeek).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(fetchWeek).toHaveBeenCalledTimes(1);
    });

    it("reads it right away when she leaves Today before they settle, and only once", async () => {
      vi.useFakeTimers();
      const { writer, fetchWeek } = setup();
      writer.settle({ userId: "u-1", modo: "casa" });
      writer.flushSettling();
      expect(fetchWeek).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(10_000);
      writer.flushSettling();
      expect(fetchWeek).toHaveBeenCalledTimes(1);
    });

    it("reads the week of a version right away when she switches version before the sends settle", async () => {
      vi.useFakeTimers();
      const { writer, fetchWeek, pending } = setup();
      writer.settle({ userId: "u-1", modo: "casa" });
      writer.settle({ userId: "u-1", modo: "maquinas" });
      expect(fetchWeek).toHaveBeenCalledWith("casa");
      pending[0]!(week("u-1"));
      await vi.advanceTimersByTimeAsync(10_000);
      expect(fetchWeek).toHaveBeenLastCalledWith("maquinas");
      expect(fetchWeek).toHaveBeenCalledTimes(2);
    });

    it("drops a read waiting to settle when she signs out", async () => {
      vi.useFakeTimers();
      const { writer, fetchWeek } = setup();
      writer.settle({ userId: "u-1", modo: "casa" });
      writer.stop("u-1");
      await vi.advanceTimersByTimeAsync(10_000);
      writer.flushSettling();
      expect(fetchWeek).not.toHaveBeenCalled();
    });
  });

  // Review R3-001: what the server accepted is in the copy at once, even if she closes the app before a refresh.
  describe("recordSent", () => {
    const sent = [{ kind: "finish", id: "finish:s-1", userId: "u-1", seq: 1, input: { dayId: "d-1", sessionClientId: "s-1" } }] as const;

    it("writes what was sent into her copy, without reading the week", async () => {
      const { writer, fetchWeek, update } = setup();
      await writer.recordSent("u-1", [...sent]);
      expect(fetchWeek).not.toHaveBeenCalled();
      expect(update).toHaveBeenCalledTimes(1);
      const [userId, next] = update.mock.calls[0]!;
      expect(userId).toBe("u-1");
      // Without a copy there is nothing to update.
      expect(next(null)).toBeNull();
    });

    it("writes nothing once she started signing out", async () => {
      const { writer, update } = setup();
      writer.stop("u-1");
      await writer.recordSent("u-1", [...sent]);
      expect(update).not.toHaveBeenCalled();
    });
  });

  // Review R4-002/R3-001 of T5: a week read that started before the server accepted a set must not
  // drop that set from the copy when it lands later.
  describe("recordSent with a refresh in flight", () => {
    const setEntry = {
      kind: "set",
      id: "c-1",
      userId: "u-1",
      seq: 1,
      input: { dayId: "d-1", sessionClientId: "s-1", dayExerciseId: "x-1", setIndex: 1, clientId: "c-1", values: { weightKg: 40, reps: 10, durationS: null, rpe: null } },
    } as const;
    const serverWeek = {
      environment: "home",
      blockPosition: 1,
      weekInBlock: 1,
      days: [
        {
          userId: "u-1",
          day: { id: "d-1", dayIndex: 1, title: "Pierna", video: null },
          days: [{ dayIndex: 1, title: "Pierna" }],
          completedDays: [],
          nextDayIndex: 1,
          sessionClientId: "fresh",
          exercises: [{ id: "x-1", loggedSets: [] }],
        },
      ],
    } as unknown as SnapshotWeek;
    const loggedIn = (snapshot: TodaySnapshot | null) => snapshot?.weeks.home?.days[0]?.exercises[0]?.loggedSets.length ?? 0;

    it("writes the accepted set into her copy", async () => {
      const { writer, update } = setup();
      await writer.recordSent("u-1", [setEntry]);
      const existing = { userId: "u-1", savedAt: 1, environment: "home", weeks: { home: serverWeek } } as TodaySnapshot;
      expect(loggedIn(update.mock.calls[0]![1](existing))).toBe(1);
    });

    it("keeps a set accepted while a week read was on its way", async () => {
      const { writer, update, pending } = setup();
      const done = writer.refresh({ userId: "u-1", modo: "casa" });
      await writer.recordSent("u-1", [setEntry]);
      pending[0]!(serverWeek);
      await done;
      const written = update.mock.calls.at(-1)![1](null);
      expect(loggedIn(written)).toBe(1);
    });

    it("does not apply again what a later week read already holds", async () => {
      const { writer, update, pending } = setup();
      await writer.recordSent("u-1", [setEntry]);
      const done = writer.refresh({ userId: "u-1", modo: "casa" });
      pending[0]!(serverWeek);
      await done;
      expect(loggedIn(update.mock.calls.at(-1)![1](null))).toBe(0);
    });
  });
});

