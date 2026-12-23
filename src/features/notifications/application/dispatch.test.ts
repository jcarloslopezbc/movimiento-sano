import { describe, expect, it, vi } from "vitest";

import { dispatchDue } from "./dispatch";
import { claimedDelivery, createFakeStore } from "./fake-store.test-support";
import type { NotificationStore, PushResult, PushSender } from "./ports";

const now = new Date("2026-12-22T18:00:00Z");

function sender(result: PushResult): PushSender & { calls: { endpoint: string; title: string; tag: string }[] } {
  const calls: { endpoint: string; title: string; tag: string }[] = [];
  return {
    calls,
    async send(target, message) {
      calls.push({ endpoint: target.endpoint, title: message.title, tag: message.tag });
      return result;
    },
  };
}

describe("dispatchDue", () => {
  it("marks a delivered push as sent and touches the device", async () => {
    const fake = createFakeStore();
    fake.setClaimed([claimedDelivery()]);
    const push = sender({ ok: true });
    const totals = await dispatchDue({ store: fake.store, sender: push, now: () => now });
    expect(totals).toEqual({ sent: 1, retried: 0, failed: 0, dropped: 0 });
    expect(push.calls).toEqual([{ endpoint: "https://push.example/device-1", title: "Nueva venta", tag: "sale:p-1" }]);
    expect(fake.calls.sent).toEqual([{ deliveryId: "d-1", subscriptionId: "s-1", at: now }]);
  });

  it("prunes a device the push service says is gone and never retries it", async () => {
    const fake = createFakeStore();
    fake.setClaimed([claimedDelivery()]);
    const totals = await dispatchDue({
      store: fake.store,
      sender: sender({ ok: false, permanent: true, statusCode: 410, error: "Gone" }),
      now: () => now,
    });
    expect(totals).toEqual({ sent: 0, retried: 0, failed: 0, dropped: 1 });
    expect(fake.calls.dropped).toEqual([{ deliveryId: "d-1", error: "Gone" }]);
    expect(fake.calls.disabled).toEqual(["s-1"]);
    expect(fake.calls.retried).toEqual([]);
  });

  it("backs off on a temporary failure and gives up after five attempts", async () => {
    const temporary: PushResult = { ok: false, permanent: false, statusCode: 503, error: "Unavailable" };

    const first = createFakeStore();
    first.setClaimed([claimedDelivery({ attempts: 1 })]);
    await dispatchDue({ store: first.store, sender: sender(temporary), now: () => now });
    expect(first.calls.retried[0]?.nextAttemptAt.toISOString()).toBe("2026-12-22T18:01:00.000Z");

    const fourth = createFakeStore();
    fourth.setClaimed([claimedDelivery({ attempts: 4 })]);
    await dispatchDue({ store: fourth.store, sender: sender(temporary), now: () => now });
    expect(fourth.calls.retried[0]?.nextAttemptAt.toISOString()).toBe("2026-12-22T20:00:00.000Z");

    const fifth = createFakeStore();
    fifth.setClaimed([claimedDelivery({ attempts: 5 })]);
    const totals = await dispatchDue({ store: fifth.store, sender: sender(temporary), now: () => now });
    expect(totals).toEqual({ sent: 0, retried: 0, failed: 1, dropped: 0 });
    expect(fifth.calls.failed).toEqual([{ deliveryId: "d-1", error: "Unavailable" }]);
    expect(fifth.calls.retried).toEqual([]);
  });

  it("does nothing when no delivery is due", async () => {
    const fake = createFakeStore();
    const totals = await dispatchDue({ store: fake.store, sender: sender({ ok: true }), now: () => now });
    expect(totals).toEqual({ sent: 0, retried: 0, failed: 0, dropped: 0 });
  });

  // T2 R4-003: one failing store write or sender must never abort the batch — the remaining
  // deliveries still go out instead of waiting for the lease to expire.
  it("keeps dispatching the rest of the batch when recording one outcome fails", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const fake = createFakeStore();
      let markSentCalls = 0;
      const store: NotificationStore = {
        ...fake.store,
        async markSent(deliveryId, subscriptionId, at) {
          if (markSentCalls++ === 0) throw new Error("delivery sent update failed: connection lost");
          await fake.store.markSent(deliveryId, subscriptionId, at);
        },
      };
      fake.setClaimed([
        claimedDelivery({ deliveryId: "d-1", subscriptionId: "s-1" }),
        claimedDelivery({
          deliveryId: "d-2",
          notificationId: "n-2",
          subscriptionId: "s-2",
          endpoint: "https://push.example/device-2",
        }),
      ]);
      const push = sender({ ok: true });
      const totals = await dispatchDue({ store, sender: push, now: () => now });
      // The first push really went out, so it stays counted as sent even though the store failed.
      expect(totals).toEqual({ sent: 2, retried: 0, failed: 0, dropped: 0 });
      expect(push.calls.map((call) => call.endpoint)).toEqual([
        "https://push.example/device-1",
        "https://push.example/device-2",
      ]);
      expect(fake.calls.sent).toEqual([{ deliveryId: "d-2", subscriptionId: "s-2", at: now }]);
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining("d-1"),
        expect.objectContaining({ message: expect.stringContaining("connection lost") }),
      );
    } finally {
      consoleError.mockRestore();
    }
  });

  it("treats a sender that throws as a temporary failure and schedules the retry with the backoff", async () => {
    const fake = createFakeStore();
    fake.setClaimed([claimedDelivery({ attempts: 1 })]);
    const push: PushSender = {
      async send() {
        throw new Error("network unreachable");
      },
    };
    const totals = await dispatchDue({ store: fake.store, sender: push, now: () => now });
    expect(totals).toEqual({ sent: 0, retried: 1, failed: 0, dropped: 0 });
    expect(fake.calls.retried).toEqual([
      { deliveryId: "d-1", nextAttemptAt: new Date("2026-12-22T18:01:00.000Z"), error: "network unreachable" },
    ]);
  });
});
