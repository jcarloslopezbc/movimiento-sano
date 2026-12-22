import { describe, expect, it } from "vitest";

import { dispatchDue } from "./dispatch";
import { claimedDelivery, createFakeStore } from "./fake-store.test-support";
import type { PushResult, PushSender } from "./ports";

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
});
