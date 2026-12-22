import { describe, expect, it } from "vitest";

import { formatPrice } from "@/features/enrollment/domain/storefront";

import type { CronSource, PainAlert, PendingTransfer, StaffNotice, SubmittedReview } from "./ports";

const { runNotificationSweep, ALERT_NOTICE_CAP } = await import("./sweep");

// Fixed clocks (UTC): 14:30Z is 08:30 Mexico City (reminders allowed), 13:00Z is 07:00 (not yet).
const MORNING = new Date("2026-12-22T14:30:00.000Z");
const EARLY = new Date("2026-12-22T13:00:00.000Z");

const transfer = (overrides: Partial<PendingTransfer> = {}): PendingTransfer => ({
  id: "p1",
  reference: "MS-AB12CD34",
  amountMxn: 1500,
  buyer: "ana@example.com",
  createdAt: new Date("2026-12-20T15:00:00.000Z"),
  ...overrides,
});

const alert = (overrides: Partial<PainAlert> = {}): PainAlert => ({
  id: "a1",
  student: "Ana",
  zones: ["Lumbar", "Cadera", "Rodilla"],
  createdAt: new Date("2026-12-22T10:00:00.000Z"),
  ...overrides,
});

const review = (overrides: Partial<SubmittedReview> = {}): SubmittedReview => ({
  id: "r1",
  student: "Ana",
  exercise: "Sentadilla",
  dueAt: new Date("2026-12-23T20:00:00.000Z"),
  ...overrides,
});

// Records the notices the way the store does: a repeated dedup key is dropped, so the tests can
// observe "exactly one per day" through the same contract the database enforces.
function fakeSender() {
  const sent: StaffNotice[] = [];
  const seen = new Set<string>();
  return {
    sent,
    send: async (notice: StaffNotice) => {
      if (seen.has(notice.dedupKey)) return;
      seen.add(notice.dedupKey);
      sent.push(notice);
    },
  };
}

type Totals = { sent: number; retried: number; failed: number; dropped: number };

function fakeDispatcher(totals: Totals | null = { sent: 3, retried: 1, failed: 0, dropped: 2 }) {
  return { dispatch: async () => totals };
}

function fakeSource(overrides: Partial<CronSource> = {}): CronSource {
  return {
    pendingTransfers: async () => [],
    painAlerts: async () => [],
    submittedReviews: async () => [],
    ...overrides,
  };
}

describe("runNotificationSweep", () => {
  it("dispatches due push deliveries and reports the totals", async () => {
    const summary = await runNotificationSweep({
      source: fakeSource(),
      sender: fakeSender(),
      dispatcher: fakeDispatcher({ sent: 3, retried: 1, failed: 0, dropped: 2 }),
      now: MORNING,
    });
    expect(summary.dispatched).toBe(3);
    expect(summary.retried).toBe(1);
    expect(summary.dropped).toBe(2);
    expect(summary.errors).toEqual([]);
  });

  it("skips the dispatch section without claiming deliveries when VAPID is not configured", async () => {
    const summary = await runNotificationSweep({
      source: fakeSource(),
      sender: fakeSender(),
      dispatcher: fakeDispatcher(null),
      now: MORNING,
    });
    expect(summary.dispatched).toBe(0);
    expect(summary.skipped.join(" ")).toMatch(/VAPID/);
  });

  it("gives no reminder to a pending transfer younger than 24 h", async () => {
    const sender = fakeSender();
    await runNotificationSweep({
      source: fakeSource({ pendingTransfers: async () => [transfer({ createdAt: new Date("2026-12-22T10:00:00.000Z") })] }),
      sender,
      dispatcher: fakeDispatcher(null),
      now: MORNING,
    });
    expect(sender.sent).toEqual([]);
  });

  it("reminds staff about a transfer unresolved for more than 24 h, one per day", async () => {
    const sender = fakeSender();
    const summary = await runNotificationSweep({
      source: fakeSource({ pendingTransfers: async () => [transfer()] }),
      sender,
      dispatcher: fakeDispatcher(null),
      now: MORNING,
    });
    expect(summary.reminders).toBe(1);
    expect(sender.sent).toEqual([
      {
        kind: "staff.transfer_reminder",
        data: { reference: "MS-AB12CD34", amount: formatPrice(1500), email: "ana@example.com", days: 1 },
        dedupKey: "transfer-reminder:p1:2026-12-22",
      },
    ]);
  });

  it("creates nothing before 08:00 Mexico City and says why", async () => {
    const sender = fakeSender();
    const summary = await runNotificationSweep({
      source: fakeSource({ pendingTransfers: async () => [transfer()] }),
      sender,
      dispatcher: fakeDispatcher(null),
      now: EARLY,
    });
    expect(summary.reminders).toBe(0);
    expect(sender.sent).toEqual([]);
    expect(summary.skipped.join(" ")).toMatch(/08:00/);
  });

  it("reuses the same dedup key on a second run the same day, so the store keeps one reminder", async () => {
    const sender = fakeSender();
    const deps = {
      source: fakeSource({ pendingTransfers: async () => [transfer()] }),
      sender,
      dispatcher: fakeDispatcher(null),
    };
    await runNotificationSweep({ ...deps, now: MORNING });
    await runNotificationSweep({ ...deps, now: new Date("2026-12-22T16:00:00.000Z") });
    const reminders = sender.sent.filter((notice) => notice.kind === "staff.transfer_reminder");
    expect(reminders).toHaveLength(1);
    expect(reminders[0]!.dedupKey).toBe("transfer-reminder:p1:2026-12-22");
  });

  it("notifies staff once per reported pain alert with its dedup key", async () => {
    const sender = fakeSender();
    const summary = await runNotificationSweep({
      source: fakeSource({ painAlerts: async () => [alert()] }),
      sender,
      dispatcher: fakeDispatcher(null),
      now: MORNING,
    });
    expect(summary.alerts).toBe(1);
    expect(sender.sent).toEqual([
      { kind: "staff.pain_reported", data: { student: "Ana", zones: "Lumbar, Cadera y Rodilla" }, dedupKey: "alert:a1" },
    ]);
  });

  it("ignores pain alerts older than 48 h", async () => {
    const sender = fakeSender();
    const summary = await runNotificationSweep({
      source: fakeSource({ painAlerts: async () => [alert({ createdAt: new Date("2026-12-20T10:00:00.000Z") })] }),
      sender,
      dispatcher: fakeDispatcher(null),
      now: MORNING,
    });
    expect(summary.alerts).toBe(0);
    expect(sender.sent).toEqual([]);
  });

  it("caps the pain notices per run", async () => {
    const sender = fakeSender();
    const many = Array.from({ length: ALERT_NOTICE_CAP + 5 }, (_, index) => alert({ id: `a${index}` }));
    const summary = await runNotificationSweep({
      source: fakeSource({ painAlerts: async () => many }),
      sender,
      dispatcher: fakeDispatcher(null),
      now: MORNING,
    });
    expect(summary.alerts).toBe(ALERT_NOTICE_CAP);
    expect(sender.sent).toHaveLength(ALERT_NOTICE_CAP);
  });

  it("notifies staff about a review due tomorrow with its dedup key", async () => {
    const sender = fakeSender();
    const summary = await runNotificationSweep({
      source: fakeSource({ submittedReviews: async () => [review()] }),
      sender,
      dispatcher: fakeDispatcher(null),
      now: MORNING,
    });
    expect(summary.reviewsDue).toBe(1);
    expect(sender.sent).toEqual([
      { kind: "staff.review_due", data: { student: "Ana", exercise: "Sentadilla" }, dedupKey: "review-due:r1" },
    ]);
  });

  it("notifies staff about a review due today, but not one due in three days", async () => {
    const sender = fakeSender();
    const summary = await runNotificationSweep({
      source: fakeSource({
        submittedReviews: async () => [
          review({ id: "today", dueAt: new Date("2026-12-22T23:00:00.000Z") }),
          review({ id: "later", dueAt: new Date("2026-12-25T20:00:00.000Z") }),
          review({ id: "past", dueAt: new Date("2026-12-20T20:00:00.000Z") }),
          review({ id: "nodate", dueAt: null }),
        ],
      }),
      sender,
      dispatcher: fakeDispatcher(null),
      now: MORNING,
    });
    expect(summary.reviewsDue).toBe(1);
    expect(sender.sent.map((notice) => notice.dedupKey)).toEqual(["review-due:today"]);
  });

  it("keeps the other sections going and reports a failing section", async () => {
    const sender = fakeSender();
    const summary = await runNotificationSweep({
      source: fakeSource({
        pendingTransfers: async () => {
          throw new Error("payments read failed");
        },
        painAlerts: async () => [alert()],
        submittedReviews: async () => [review()],
      }),
      sender,
      dispatcher: fakeDispatcher(),
      now: MORNING,
    });
    expect(summary.dispatched).toBe(3);
    expect(summary.alerts).toBe(1);
    expect(summary.reviewsDue).toBe(1);
    expect(summary.reminders).toBe(0);
    expect(summary.errors).toEqual(["reminders: payments read failed"]);
  });

  it("reports a failing dispatch section without stopping the notices", async () => {
    const sender = fakeSender();
    const summary = await runNotificationSweep({
      source: fakeSource({ painAlerts: async () => [alert()] }),
      sender,
      dispatcher: {
        dispatch: async () => {
          throw new Error("deliveries claim failed");
        },
      },
      now: MORNING,
    });
    expect(summary.dispatched).toBe(0);
    expect(summary.errors).toEqual(["dispatch: deliveries claim failed"]);
    expect(summary.alerts).toBe(1);
  });
});
