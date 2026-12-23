import { describe, expect, it } from "vitest";

import { notify, notifyStaff } from "./notify";
import { createFakeStore } from "./fake-store.test-support";

const noon = new Date("2026-12-22T18:00:00Z"); // 12:00 Mexico City

describe("notify", () => {
  it("records one inbox row per recipient and one delivery per live device", async () => {
    const fake = createFakeStore({
      subscriptions: [
        { subscriptionId: "s-1", userId: "u-1" },
        { subscriptionId: "s-2", userId: "u-1" },
      ],
    });
    const outcome = await notify(
      { store: fake.store, now: () => noon },
      {
        kind: "student.payment_confirmed",
        data: { program: "Sistema de Fuerza Progresiva" },
        recipients: ["u-1", "u-1"],
        dedupKey: "payment:p-1",
      },
    );
    expect(outcome).toEqual({ notifications: 1, deliveries: 2 });
    expect(fake.notifications[0]).toMatchObject({
      userId: "u-1",
      audience: "student",
      kind: "student.payment_confirmed",
      title: "Pago confirmado",
      body: "Sistema de Fuerza Progresiva ya está activo.",
      url: "/app",
      priority: "urgent",
      dedupKey: "payment:p-1",
      createdBy: null,
    });
    expect(fake.deliveries.map((row) => row.nextAttemptAt.toISOString())).toEqual([
      noon.toISOString(),
      noon.toISOString(),
    ]);
  });

  it("keeps the inbox row when the student has no device, and queues nothing", async () => {
    const fake = createFakeStore();
    const outcome = await notify(
      { store: fake.store, now: () => noon },
      {
        kind: "student.payment_rejected",
        data: { reference: "MS-AB12CD34" },
        recipients: ["u-1"],
        dedupKey: "transfer-rejected:p-1",
      },
    );
    expect(outcome).toEqual({ notifications: 1, deliveries: 0 });
    expect(fake.notifications).toHaveLength(1);
    expect(fake.notifications[0]?.url).toBe("/app/compra/transferencia/MS-AB12CD34");
  });

  it("records the same fact only once", async () => {
    const fake = createFakeStore({ subscriptions: [{ subscriptionId: "s-1", userId: "u-1" }] });
    const request = {
      kind: "student.payment_confirmed" as const,
      data: { program: "Fuerza" },
      recipients: ["u-1"],
      dedupKey: "payment:p-1",
    };
    expect(await notify({ store: fake.store, now: () => noon }, request)).toEqual({
      notifications: 1,
      deliveries: 1,
    });
    expect(await notify({ store: fake.store, now: () => noon }, request)).toEqual({
      notifications: 0,
      deliveries: 0,
    });
    expect(fake.notifications).toHaveLength(1);
    expect(fake.deliveries).toHaveLength(1);
  });

  it("rings the staff right away in the middle of the night", async () => {
    const fake = createFakeStore({
      staff: ["coach-1", "admin-1"],
      subscriptions: [
        { subscriptionId: "s-c", userId: "coach-1" },
        { subscriptionId: "s-a", userId: "admin-1" },
      ],
    });
    const three = new Date("2026-12-22T09:00:00Z"); // 03:00 Mexico City
    const outcome = await notifyStaff(
      { store: fake.store, now: () => three },
      {
        kind: "staff.transfer_pending",
        data: { reference: "MS-AB12CD34", amount: "$1,200", email: "ana@example.com" },
        dedupKey: "transfer-pending:p-1",
      },
    );
    expect(outcome).toEqual({ notifications: 2, deliveries: 2 });
    expect(fake.notifications.map((row) => row.audience)).toEqual(["staff", "staff"]);
    expect(fake.deliveries.every((row) => row.nextAttemptAt.toISOString() === three.toISOString())).toBe(true);
  });

  it("does nothing when there are no recipients", async () => {
    const fake = createFakeStore();
    const outcome = await notifyStaff(
      { store: fake.store, now: () => noon },
      { kind: "staff.sale", data: { program: "F", amount: "$1", email: "a@b.mx" }, dedupKey: "sale:p-1" },
    );
    expect(outcome).toEqual({ notifications: 0, deliveries: 0 });
    expect(fake.notifications).toHaveLength(0);
  });

  it("never caps or holds staff notices, whatever the hour or their volume", async () => {
    const three = new Date("2026-12-22T09:00:00Z"); // 03:00 Mexico City
    const staffFake = createFakeStore({
      staff: ["u-1"],
      subscriptions: [{ subscriptionId: "s-1", userId: "u-1" }],
    });
    staffFake.seedRegularPushes("u-1", 5, three);
    const staffOutcome = await notifyStaff(
      { store: staffFake.store, now: () => three },
      {
        kind: "staff.transfer_reminder",
        data: { reference: "MS-1", amount: "$1", email: "a@b.mx", days: 2 },
        dedupKey: "transfer-reminder:p-1:2026-12-22",
      },
    );
    expect(staffOutcome).toEqual({ notifications: 1, deliveries: 1 });
    expect(staffFake.deliveries[0]?.nextAttemptAt.toISOString()).toBe(three.toISOString());
  });

  // The daily cap counts pushes that were actually queued (T2 R1-cap-count-semantics): a notice
  // recorded while the student had no device — or one that is capped anyway — must not eat the
  // quota of the two regular pushes she may still get that day.
  describe("the daily cap", () => {
    const regularNotice = (dedupKey: string) => ({
      kind: "student.program_start" as const,
      data: { program: "Fuerza", when: "today" as const },
      recipients: ["u-1"],
      dedupKey,
    });

    it("does not consume the quota of a notice recorded while she had no device", async () => {
      const fake = createFakeStore({ now: () => noon });
      const first = await notify({ store: fake.store, now: () => noon }, regularNotice("program-start:e-1"));
      expect(first).toEqual({ notifications: 1, deliveries: 0 });
      expect(fake.notifications).toHaveLength(1); // the inbox row lands
      expect(fake.deliveries).toHaveLength(0);

      // She activates her device afterwards: the deviceless notice must not have eaten the quota.
      fake.seedRegularPushes("u-1", 1, noon);
      fake.setSubscriptions([{ subscriptionId: "s-1", userId: "u-1" }]);
      const second = await notify({ store: fake.store, now: () => noon }, regularNotice("program-start:e-2"));
      expect(second).toEqual({ notifications: 1, deliveries: 1 });
    });

    it("counts every regular notice that really queued a push", async () => {
      const fake = createFakeStore({
        now: () => noon,
        subscriptions: [{ subscriptionId: "s-1", userId: "u-1" }],
      });
      fake.seedRegularPushes("u-1", 1, noon);
      const first = await notify({ store: fake.store, now: () => noon }, regularNotice("program-start:e-1"));
      expect(first).toEqual({ notifications: 1, deliveries: 1 });

      const second = await notify({ store: fake.store, now: () => noon }, regularNotice("program-start:e-2"));
      expect(second).toEqual({ notifications: 1, deliveries: 0 });
    });

    it("skips the push after two regular pushes in a day, while the inbox row still lands", async () => {
      const fake = createFakeStore({
        now: () => noon,
        subscriptions: [{ subscriptionId: "s-1", userId: "u-1" }],
      });
      const outcomes = [];
      for (let i = 1; i <= 3; i++) {
        outcomes.push(await notify({ store: fake.store, now: () => noon }, regularNotice(`program-start:e-${i}`)));
      }
      expect(outcomes.map((outcome) => outcome.deliveries)).toEqual([1, 1, 0]);
      expect(outcomes[2]).toEqual({ notifications: 1, deliveries: 0 });
      expect(fake.deliveries).toHaveLength(2);
      expect(fake.notifications).toHaveLength(3);
    });
  });
});
