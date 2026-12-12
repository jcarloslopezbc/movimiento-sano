import { describe, expect, it, vi } from "vitest";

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
  const writer = createSnapshotWriter({ fetchWeek, store: () => ({ update, read: vi.fn() }), now: () => 100 });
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
});
