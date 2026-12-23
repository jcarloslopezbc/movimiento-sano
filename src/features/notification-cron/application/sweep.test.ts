import { describe, expect, it } from "vitest";

import { formatPrice } from "@/features/enrollment/domain/storefront";

import type { CronSource, AnsweredReview, AwaitingUploadReview, DueBroadcast, FinishedBlock, MembershipDeadline, PainAlert, PendingTransfer, ProgramStart, StaffNotice, StudentNotice, StudentPendingTransfer, SubmittedReview, WeekDoneCandidate, WeekPublishedCandidate, WelcomeUpdate } from "./ports";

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

const programStart = (overrides: Partial<ProgramStart> = {}): ProgramStart => ({
  userId: "u1",
  enrollmentId: "e1",
  programTitle: "Sistema de Fuerza Progresiva",
  startsOn: "2026-12-22",
  ...overrides,
});

const welcomeUpdate = (overrides: Partial<WelcomeUpdate> = {}): WelcomeUpdate => ({
  userId: "u1",
  programId: "p1",
  programTitle: "Sistema de Fuerza Progresiva",
  welcomeUpdatedAt: "2026-12-21T10:00:00.123456+00:00",
  ...overrides,
});

const membership = (overrides: Partial<MembershipDeadline> = {}): MembershipDeadline => ({
  userId: "u1",
  membershipId: "m1",
  planTitle: "Membresía mensual",
  endsOn: "2026-12-29",
  autoRenew: false,
  ...overrides,
});

const studentTransfer = (overrides: Partial<StudentPendingTransfer> = {}): StudentPendingTransfer => ({
  id: "s1",
  userId: "u1",
  reference: "MS-AB12CD34",
  amountMxn: 1200,
  createdAt: new Date("2026-12-20T13:30:00.000Z"),
  ...overrides,
});

const weekDone = (overrides: Partial<WeekDoneCandidate> = {}): WeekDoneCandidate => ({
  userId: "u1",
  enrollmentId: "e1",
  blockPosition: 1,
  week: 3,
  weekDone: true,
  next: true,
  checkinDone: false,
  ...overrides,
});

const finishedBlock = (overrides: Partial<FinishedBlock> = {}): FinishedBlock => ({
  userId: "u1",
  enrollmentId: "e1",
  programTitle: "Sistema de Fuerza Progresiva",
  finishedOn: "2026-12-21",
  otherActiveEnrollment: false,
  nextBlock: 3,
  ...overrides,
});

// 4 h after the stamp the fake source carries: inside the 24 h window of MORNING.
const weekPublished = (overrides: Partial<WeekPublishedCandidate> = {}): WeekPublishedCandidate => ({
  userId: "u1",
  enrollmentId: "e1",
  weekId: "w1",
  week: 3,
  publishedAt: new Date("2026-12-22T10:30:00.000Z"),
  readable: true,
  ...overrides,
});

const awaitingUpload = (overrides: Partial<AwaitingUploadReview> = {}): AwaitingUploadReview => ({
  id: "r1",
  userId: "u1",
  exercise: "Sentadilla búlgara",
  paidAt: new Date("2026-12-20T13:30:00.000Z"),
  ...overrides,
});

const answeredReview = (overrides: Partial<AnsweredReview> = {}): AnsweredReview => ({
  id: "r1",
  userId: "u1",
  exercise: "Sentadilla búlgara",
  answeredAt: new Date("2026-12-16T10:00:00.000Z"),
  ...overrides,
});

const broadcast = (overrides: Partial<DueBroadcast> = {}): DueBroadcast => ({
  id: "nb1",
  title: "Aviso del equipo",
  body: "El sábado entrenamos juntos.",
  url: "/app/avisos",
  audience: { kind: "all" },
  createdBy: "00000000-0000-0000-0000-00000000bc01",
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

function fakeStudentSender() {
  const sent: StudentNotice[] = [];
  const seen = new Set<string>();
  return {
    sent,
    send: async (notice: StudentNotice) => {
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
    programStarts: async () => [],
    welcomeUpdates: async () => [],
    membershipsEnding: async () => [],
    pendingStudentTransfers: async () => [],
    weekDoneCandidates: async () => [],
    weekPublishedCandidates: async () => [],
    finishedBlocks: async () => [],
    awaitingUploadReviews: async () => [],
    answeredReviews: async () => [],
    scheduledBroadcasts: async () => [],
    broadcastAudience: async () => [],
    broadcastedTodaySince: async () => [],
    markBroadcastSent: async () => {},
    ...overrides,
  };
}

// A sweep call with every fake collaborator; the sender and the clock can be swapped per test.
function fakeDeps(overrides: {
  source?: Partial<CronSource>;
  sender?: ReturnType<typeof fakeSender>;
  studentSender?: ReturnType<typeof fakeStudentSender>;
  dispatcher?: ReturnType<typeof fakeDispatcher>;
  now?: Date;
} = {}) {
  return {
    source: fakeSource(overrides.source),
    sender: overrides.sender ?? fakeSender(),
    studentSender: overrides.studentSender ?? fakeStudentSender(),
    dispatcher: overrides.dispatcher ?? fakeDispatcher(null),
    ...(overrides.now === undefined ? {} : { now: overrides.now }),
  };
}

describe("runNotificationSweep", () => {
  it("dispatches due push deliveries and reports the totals", async () => {
    const summary = await runNotificationSweep({
      source: fakeSource(),
      sender: fakeSender(),
      dispatcher: fakeDispatcher({ sent: 3, retried: 1, failed: 0, dropped: 2 }),
      studentSender: fakeStudentSender(),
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
      studentSender: fakeStudentSender(),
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
      studentSender: fakeStudentSender(),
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
      studentSender: fakeStudentSender(),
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
      studentSender: fakeStudentSender(),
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
      studentSender: fakeStudentSender(),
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
      studentSender: fakeStudentSender(),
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
      studentSender: fakeStudentSender(),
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
      studentSender: fakeStudentSender(),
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
      studentSender: fakeStudentSender(),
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
      studentSender: fakeStudentSender(),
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
      studentSender: fakeStudentSender(),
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
      studentSender: fakeStudentSender(),
      now: MORNING,
    });
    expect(summary.dispatched).toBe(0);
    expect(summary.errors).toEqual(["dispatch: deliveries claim failed"]);
    expect(summary.alerts).toBe(1);
  });

  it("notices a program starting today and one starting tomorrow, and nothing outside the two days", async () => {
    const studentSender = fakeStudentSender();
    const summary = await runNotificationSweep({
      ...fakeDeps({
        source: {
          programStarts: async () => [
            programStart(),
            programStart({ userId: "u2", enrollmentId: "e2", programTitle: "Movilidad", startsOn: "2026-12-23" }),
            programStart({ userId: "u3", enrollmentId: "e3", startsOn: "2026-12-24" }),
            programStart({ userId: "u4", enrollmentId: "e4", startsOn: "2026-12-21" }),
          ],
        },
        studentSender,
      }),
      now: MORNING,
    });
    expect(summary.studentStarts).toBe(2);
    expect(studentSender.sent).toEqual([
      {
        userId: "u1",
        kind: "student.program_start",
        data: { program: "Sistema de Fuerza Progresiva", when: "today" },
        dedupKey: "program-start:e1",
      },
      {
        userId: "u2",
        kind: "student.program_start",
        data: { program: "Movilidad", when: "tomorrow" },
        dedupKey: "program-start-tomorrow:e2",
      },
    ]);
  });

  it("creates only the tomorrow notice when only tomorrow's date starts", async () => {
    const studentSender = fakeStudentSender();
    const summary = await runNotificationSweep({
      ...fakeDeps({
        source: { programStarts: async () => [programStart({ enrollmentId: "e9", startsOn: "2026-12-23" })] },
        studentSender,
      }),
      now: MORNING,
    });
    expect(summary.studentStarts).toBe(1);
    expect(studentSender.sent).toEqual([
      expect.objectContaining({ dedupKey: "program-start-tomorrow:e9", data: { program: "Sistema de Fuerza Progresiva", when: "tomorrow" } }),
    ]);
  });

  it("reuses the same program-start dedup key on a second run the same day", async () => {
    const studentSender = fakeStudentSender();
    const deps = {
      ...fakeDeps({ source: { programStarts: async () => [programStart()] }, studentSender }),
    };
    await runNotificationSweep({ ...deps, now: MORNING });
    await runNotificationSweep({ ...deps, now: new Date("2026-12-22T16:00:00.000Z") });
    expect(studentSender.sent).toHaveLength(1);
  });

  it("notices one welcome update with the timestamp in its dedup key", async () => {
    const studentSender = fakeStudentSender();
    const summary = await runNotificationSweep({
      ...fakeDeps({ source: { welcomeUpdates: async () => [welcomeUpdate()] }, studentSender }),
      now: MORNING,
    });
    expect(summary.studentWelcome).toBe(1);
    expect(studentSender.sent).toEqual([
      {
        userId: "u1",
        kind: "student.welcome_new",
        data: { program: "Sistema de Fuerza Progresiva" },
        dedupKey: "welcome:p1:2026-12-21T10:00:00.123456+00:00",
      },
    ]);
  });

  it("keys a later welcome edit as a new notice instead of swallowing it", async () => {
    const studentSender = fakeStudentSender();
    const deps = {
      ...fakeDeps({
        source: {
          welcomeUpdates: async () => [
            welcomeUpdate({ welcomeUpdatedAt: "2026-12-21T10:00:00.123456+00:00" }),
            welcomeUpdate({ userId: "u2", programId: "p1", welcomeUpdatedAt: "2026-12-22T09:00:00.654321+00:00" }),
          ],
        },
        studentSender,
      }),
    };
    await runNotificationSweep({ ...deps, now: MORNING });
    expect(studentSender.sent.map((notice) => notice.dedupKey)).toHaveLength(2);
  });

  it("notices a membership ending exactly 7 days out, but not 8", async () => {
    const studentSender = fakeStudentSender();
    const summary = await runNotificationSweep({
      ...fakeDeps({
        source: {
          membershipsEnding: async () => [
            membership(),
            membership({ userId: "u2", membershipId: "m2", endsOn: "2026-12-30" }),
          ],
        },
        studentSender,
      }),
      now: MORNING,
    });
    expect(summary.studentMemberships).toBe(1);
    expect(studentSender.sent).toEqual([
      {
        userId: "u1",
        kind: "student.membership_expiring",
        data: { plan: "Membresía mensual", date: "29 de diciembre" },
        dedupKey: "membership-expiring:m1:2026-12-29",
      },
    ]);
  });

  it("skips the expiring notice for a self-renewing subscription, but still notices when it ended yesterday", async () => {
    const studentSender = fakeStudentSender();
    const summary = await runNotificationSweep({
      ...fakeDeps({
        source: {
          membershipsEnding: async () => [
            membership({ autoRenew: true }),
            membership({ userId: "u2", membershipId: "m2", autoRenew: true, endsOn: "2026-12-21" }),
          ],
        },
        studentSender,
      }),
      now: MORNING,
    });
    expect(summary.studentMemberships).toBe(1);
    expect(studentSender.sent).toEqual([
      {
        userId: "u2",
        kind: "student.membership_ended",
        data: { plan: "Membresía mensual" },
        dedupKey: "membership-ended:m2:2026-12-21",
      },
    ]);
  });

  it("keeps an ended-today membership as expiring and notices ended yesterday only", async () => {
    const studentSender = fakeStudentSender();
    const summary = await runNotificationSweep({
      ...fakeDeps({
        source: {
          membershipsEnding: async () => [
            membership({ userId: "u2", membershipId: "m2", endsOn: "2026-12-22" }),
            membership({ userId: "u3", membershipId: "m3", endsOn: "2026-12-21" }),
            membership({ userId: "u4", membershipId: "m4", endsOn: "2026-12-20" }),
          ],
        },
        studentSender,
      }),
      now: MORNING,
    });
    expect(summary.studentMemberships).toBe(2);
    expect(studentSender.sent.map((notice) => notice.kind)).toEqual([
      "student.membership_expiring",
      "student.membership_ended",
    ]);
  });

  it("gives the student her pending-transfer notice after 48 h, not before", async () => {
    const studentSender = fakeStudentSender();
    const summary = await runNotificationSweep({
      ...fakeDeps({
        source: {
          pendingStudentTransfers: async () => [
            studentTransfer({ createdAt: new Date("2026-12-20T15:30:00.000Z") }), // 47 h
            studentTransfer({ id: "s2", userId: "u2", createdAt: new Date("2026-12-20T13:30:00.000Z") }), // 49 h
          ],
        },
        studentSender,
      }),
      now: MORNING,
    });
    expect(summary.studentTransfers).toBe(1);
    expect(studentSender.sent).toEqual([
      {
        userId: "u2",
        kind: "student.transfer_pending",
        data: { reference: "MS-AB12CD34", amount: formatPrice(1200) },
        dedupKey: "transfer-pending-student:s2",
      },
    ]);
  });

  it("sends one combined week-done notice when her week is done, the next is published and the check-in is pending", async () => {
    const studentSender = fakeStudentSender();
    const summary = await runNotificationSweep({
      ...fakeDeps({ source: { weekDoneCandidates: async () => [weekDone()] }, studentSender }),
      now: MORNING,
    });
    expect(summary.studentWeeks).toBe(1);
    expect(studentSender.sent).toEqual([
      {
        userId: "u1",
        kind: "student.week_done",
        data: { week: 3, next: true, checkinDone: false },
        dedupKey: "week-done:e1:1:3",
      },
    ]);
  });

  it("words the advance-only notice when the check-in is already answered", async () => {
    const studentSender = fakeStudentSender();
    const summary = await runNotificationSweep({
      ...fakeDeps({ source: { weekDoneCandidates: async () => [weekDone({ checkinDone: true })] }, studentSender }),
      now: MORNING,
    });
    expect(summary.studentWeeks).toBe(1);
    expect(studentSender.sent).toEqual([
      {
        userId: "u1",
        kind: "student.week_done",
        data: { week: 3, next: true, checkinDone: true },
        dedupKey: "week-done:e1:1:3",
      },
    ]);
  });

  it("asks only for the check-in when the week is done but there is nothing to advance to", async () => {
    const studentSender = fakeStudentSender();
    const summary = await runNotificationSweep({
      ...fakeDeps({ source: { weekDoneCandidates: async () => [weekDone({ next: false })] }, studentSender }),
      now: MORNING,
    });
    expect(summary.studentWeeks).toBe(1);
    expect(studentSender.sent).toEqual([
      {
        userId: "u1",
        kind: "student.week_done",
        data: { week: 3, next: false, checkinDone: false },
        dedupKey: "week-done:e1:1:3",
      },
    ]);
  });

  it("sends nothing for a week that is not completed", async () => {
    const studentSender = fakeStudentSender();
    const summary = await runNotificationSweep({
      ...fakeDeps({ source: { weekDoneCandidates: async () => [weekDone({ weekDone: false })] }, studentSender }),
      now: MORNING,
    });
    expect(summary.studentWeeks).toBe(0);
    expect(studentSender.sent).toEqual([]);
  });

  it("sends nothing when there is nothing left to do: no next week and the check-in answered", async () => {
    const studentSender = fakeStudentSender();
    const summary = await runNotificationSweep({
      ...fakeDeps({ source: { weekDoneCandidates: async () => [weekDone({ next: false, checkinDone: true })] }, studentSender }),
      now: MORNING,
    });
    expect(summary.studentWeeks).toBe(0);
    expect(studentSender.sent).toEqual([]);
  });

  it("reuses the same week-done dedup key on a second run", async () => {
    const studentSender = fakeStudentSender();
    const deps = { ...fakeDeps({ source: { weekDoneCandidates: async () => [weekDone()] }, studentSender }) };
    await runNotificationSweep({ ...deps, now: MORNING });
    await runNotificationSweep({ ...deps, now: new Date("2026-12-22T16:00:00.000Z") });
    expect(studentSender.sent).toHaveLength(1);
    expect(studentSender.sent[0]!.dedupKey).toBe("week-done:e1:1:3");
  });

  it("notices a block finished yesterday or earlier, not one finished today", async () => {
    const studentSender = fakeStudentSender();
    const summary = await runNotificationSweep({
      ...fakeDeps({
        source: {
          finishedBlocks: async () => [
            finishedBlock(),
            finishedBlock({ userId: "u2", enrollmentId: "e2", finishedOn: "2026-12-22" }),
            finishedBlock({ userId: "u3", enrollmentId: "e3", finishedOn: "2026-12-20" }),
          ],
        },
        studentSender,
      }),
      now: MORNING,
    });
    expect(summary.studentBlocks).toBe(2);
    expect(studentSender.sent).toEqual([
      {
        userId: "u1",
        kind: "student.block_finished",
        data: { program: "Sistema de Fuerza Progresiva" },
        dedupKey: "block-finished:e1",
      },
      {
        userId: "u3",
        kind: "student.block_finished",
        data: { program: "Sistema de Fuerza Progresiva" },
        dedupKey: "block-finished:e3",
      },
    ]);
  });

  it("skips a finished block while another enrollment of that program is active", async () => {
    const studentSender = fakeStudentSender();
    const summary = await runNotificationSweep({
      ...fakeDeps({ source: { finishedBlocks: async () => [finishedBlock({ otherActiveEnrollment: true })] }, studentSender }),
      now: MORNING,
    });
    expect(summary.studentBlocks).toBe(0);
    expect(studentSender.sent).toEqual([]);
  });

  it("skips a finished block when there is no block left to buy", async () => {
    const studentSender = fakeStudentSender();
    const summary = await runNotificationSweep({
      ...fakeDeps({ source: { finishedBlocks: async () => [finishedBlock({ nextBlock: null })] }, studentSender }),
      now: MORNING,
    });
    expect(summary.studentBlocks).toBe(0);
    expect(studentSender.sent).toEqual([]);
  });

  it("notices the week she is on becoming published, one notice per week and student (T7b2: S1)", async () => {
    const studentSender = fakeStudentSender();
    const summary = await runNotificationSweep({
      ...fakeDeps({ source: { weekPublishedCandidates: async () => [weekPublished()] }, studentSender }),
      now: MORNING,
    });
    expect(summary.studentWeeksPublished).toBe(1);
    expect(studentSender.sent).toEqual([
      {
        userId: "u1",
        kind: "student.week_published",
        data: { week: 3 },
        dedupKey: "week-published:w1:u1",
      },
    ]);
  });

  it("stays quiet about a week published more than 24 h ago", async () => {
    const studentSender = fakeStudentSender();
    const summary = await runNotificationSweep({
      ...fakeDeps({
        source: {
          weekPublishedCandidates: async () => [weekPublished({ publishedAt: new Date("2026-12-21T13:30:00.000Z") })], // 25 h
        },
        studentSender,
      }),
      now: MORNING,
    });
    expect(summary.studentWeeksPublished).toBe(0);
    expect(studentSender.sent).toEqual([]);
  });

  it("sends nothing for a week staff closed again after stamping it (the gate)", async () => {
    const studentSender = fakeStudentSender();
    const summary = await runNotificationSweep({
      ...fakeDeps({ source: { weekPublishedCandidates: async () => [weekPublished({ readable: false })] }, studentSender }),
      now: MORNING,
    });
    expect(summary.studentWeeksPublished).toBe(0);
    expect(studentSender.sent).toEqual([]);
  });

  it("sends one notice per student on the same published week, each with her own dedup key", async () => {
    const studentSender = fakeStudentSender();
    const summary = await runNotificationSweep({
      ...fakeDeps({
        source: {
          weekPublishedCandidates: async () => [
            weekPublished(),
            weekPublished({ userId: "u2", enrollmentId: "e2" }),
          ],
        },
        studentSender,
      }),
      now: MORNING,
    });
    expect(summary.studentWeeksPublished).toBe(2);
    expect(studentSender.sent.map((notice) => notice.dedupKey)).toEqual(["week-published:w1:u1", "week-published:w1:u2"]);
  });

  it("reuses the same week-published dedup key on a second run", async () => {
    const studentSender = fakeStudentSender();
    const deps = { ...fakeDeps({ source: { weekPublishedCandidates: async () => [weekPublished()] }, studentSender }) };
    await runNotificationSweep({ ...deps, now: MORNING });
    await runNotificationSweep({ ...deps, now: new Date("2026-12-22T16:00:00.000Z") });
    expect(studentSender.sent).toHaveLength(1);
    expect(studentSender.sent[0]!.dedupKey).toBe("week-published:w1:u1");
  });

  it("keeps the week-published section going when the week-done one fails, and reports each", async () => {
    const studentSender = fakeStudentSender();
    const summary = await runNotificationSweep({
      ...fakeDeps({
        source: {
          weekDoneCandidates: async () => {
            throw new Error("week done read failed");
          },
          weekPublishedCandidates: async () => [weekPublished()],
        },
        studentSender,
      }),
      now: MORNING,
    });
    expect(summary.studentWeeks).toBe(0);
    expect(summary.studentWeeksPublished).toBe(1);
    expect(summary.errors).toEqual(["studentWeeks: week done read failed"]);
  });

  it("reports a failing week-published section without stopping the others", async () => {
    const studentSender = fakeStudentSender();
    const summary = await runNotificationSweep({
      ...fakeDeps({
        source: {
          weekPublishedCandidates: async () => {
            throw new Error("week published read failed");
          },
          finishedBlocks: async () => [finishedBlock()],
        },
        studentSender,
      }),
      now: MORNING,
    });
    expect(summary.studentWeeksPublished).toBe(0);
    expect(summary.studentBlocks).toBe(1);
    expect(summary.errors).toEqual(["studentWeeksPublished: week published read failed"]);
  });

  it("keeps the week and block sections going when one of them fails, and reports each", async () => {
    const studentSender = fakeStudentSender();
    const summary = await runNotificationSweep({
      ...fakeDeps({
        source: {
          weekDoneCandidates: async () => {
            throw new Error("week done read failed");
          },
          finishedBlocks: async () => [finishedBlock()],
        },
        studentSender,
      }),
      now: MORNING,
    });
    expect(summary.studentWeeks).toBe(0);
    expect(summary.studentBlocks).toBe(1);
    expect(summary.errors).toEqual(["studentWeeks: week done read failed"]);
  });

  it("gives the upload reminder to a review paid 49 h ago, not one paid 47 h ago", async () => {
    const studentSender = fakeStudentSender();
    const summary = await runNotificationSweep({
      ...fakeDeps({
        source: {
          awaitingUploadReviews: async () => [
            awaitingUpload({ paidAt: new Date("2026-12-20T15:30:00.000Z") }), // 47 h
            awaitingUpload({ id: "r2", userId: "u2", paidAt: new Date("2026-12-20T13:30:00.000Z") }), // 49 h
          ],
        },
        studentSender,
      }),
      now: MORNING,
    });
    expect(summary.studentReviewUploads).toBe(1);
    expect(studentSender.sent).toEqual([
      {
        userId: "u2",
        kind: "student.review_upload_reminder",
        data: { exercise: "Sentadilla búlgara" },
        dedupKey: "review-upload:r2",
      },
    ]);
  });

  it("reuses the same upload-reminder dedup key on a second run", async () => {
    const studentSender = fakeStudentSender();
    const deps = { ...fakeDeps({ source: { awaitingUploadReviews: async () => [awaitingUpload()] }, studentSender }) };
    await runNotificationSweep({ ...deps, now: MORNING });
    await runNotificationSweep({ ...deps, now: new Date("2026-12-22T16:00:00.000Z") });
    expect(studentSender.sent).toHaveLength(1);
    expect(studentSender.sent[0]!.dedupKey).toBe("review-upload:r1");
  });

  it("answers the answered-review notice for an answer 6 days old, not one 8 days old", async () => {
    const studentSender = fakeStudentSender();
    const summary = await runNotificationSweep({
      ...fakeDeps({
        source: {
          answeredReviews: async () => [
            answeredReview({ answeredAt: new Date("2026-12-16T10:00:00.000Z") }), // 6 days
            answeredReview({ id: "r2", userId: "u2", answeredAt: new Date("2026-12-14T10:00:00.000Z") }), // 8 days
          ],
        },
        studentSender,
      }),
      now: MORNING,
    });
    expect(summary.studentReviewAnswers).toBe(1);
    expect(studentSender.sent).toEqual([
      {
        userId: "u1",
        kind: "student.review_answered",
        data: { exercise: "Sentadilla búlgara" },
        dedupKey: "review-answered:r1",
      },
    ]);
  });

  it("sends one notice per review row with its own dedup key", async () => {
    const studentSender = fakeStudentSender();
    const summary = await runNotificationSweep({
      ...fakeDeps({
        source: {
          awaitingUploadReviews: async () => [awaitingUpload({ id: "r1", userId: "u1" }), awaitingUpload({ id: "r2", userId: "u2", exercise: null })],
          answeredReviews: async () => [answeredReview({ id: "r3", userId: "u3" }), answeredReview({ id: "r4", userId: "u4", exercise: null })],
        },
        studentSender,
      }),
      now: MORNING,
    });
    expect(summary.studentReviewUploads).toBe(2);
    expect(summary.studentReviewAnswers).toBe(2);
    expect(
      studentSender.sent.map((notice) => [notice.kind, "exercise" in notice.data ? notice.data.exercise : null, notice.dedupKey]),
    ).toEqual([
      ["student.review_upload_reminder", "Sentadilla búlgara", "review-upload:r1"],
      ["student.review_upload_reminder", null, "review-upload:r2"],
      ["student.review_answered", "Sentadilla búlgara", "review-answered:r3"],
      ["student.review_answered", null, "review-answered:r4"],
    ]);
  });

  it("keeps the review sections going when one of them fails, and reports each", async () => {
    const studentSender = fakeStudentSender();
    const summary = await runNotificationSweep({
      ...fakeDeps({
        source: {
          awaitingUploadReviews: async () => {
            throw new Error("awaiting uploads read failed");
          },
          answeredReviews: async () => [answeredReview()],
        },
        studentSender,
      }),
      now: MORNING,
    });
    expect(summary.studentReviewUploads).toBe(0);
    expect(summary.studentReviewAnswers).toBe(1);
    expect(summary.errors).toEqual(["studentReviewUploads: awaiting uploads read failed"]);
  });

  it("keeps every student section going when another one fails, and reports the failure", async () => {
    const studentSender = fakeStudentSender();
    const summary = await runNotificationSweep({
      ...fakeDeps({
        source: {
          programStarts: async () => {
            throw new Error("program starts read failed");
          },
          welcomeUpdates: async () => [welcomeUpdate()],
          membershipsEnding: async () => [membership({ userId: "u3", membershipId: "m3", endsOn: "2026-12-21" })],
          pendingStudentTransfers: async () => [studentTransfer()],
        },
        studentSender,
      }),
      now: MORNING,
    });
    expect(summary.studentWelcome).toBe(1);
    expect(summary.studentMemberships).toBe(1);
    expect(summary.studentTransfers).toBe(1);
    expect(summary.studentStarts).toBe(0);
    expect(summary.errors).toEqual(["studentStarts: program starts read failed"]);
  });

  // Broadcasts (T9a: S3). The fake store below models the real contract the tests need: a student
  // who received a `student.message` since the day start is skipped, and the send is what fills
  // that set, so two broadcasts due in the same run are resolved against the first one's sends.
  function fakeBroadcastDeps(overrides: {
    broadcasts?: DueBroadcast[];
    audiences?: Record<string, string[]>;
    alreadyToday?: string[];
    sender?: ReturnType<typeof fakeStudentSender>;
    markBroadcastSent?: CronSource["markBroadcastSent"];
  } = {}) {
    const messaged = new Set<string>(overrides.alreadyToday ?? []);
    const source = fakeSource({
      scheduledBroadcasts: async () => overrides.broadcasts ?? [],
      broadcastAudience: async (audience) => overrides.audiences?.[String(audience.kind)] ?? [],
      broadcastedTodaySince: async () => [...messaged],
      ...(overrides.markBroadcastSent ? { markBroadcastSent: overrides.markBroadcastSent } : {}),
    });
    const sender = overrides.sender ?? fakeStudentSender();
    const studentSender = {
      send: async (notice: StudentNotice) => {
        messaged.add(notice.userId);
        await sender.send(notice);
      },
    };
    return { source, studentSender, sender, messaged };
  }

  it("sends a due broadcast to its audience as a student.message with its dedup key and createdBy", async () => {
    const { source, studentSender, sender } = fakeBroadcastDeps({
      broadcasts: [broadcast()],
      audiences: { all: ["u1", "u2"] },
    });
    const summary = await runNotificationSweep({ source, sender: fakeSender(), studentSender, dispatcher: fakeDispatcher(null), now: MORNING });
    expect(summary.broadcasts).toBe(2);
    expect(sender.sent).toEqual([
      {
        userId: "u1",
        kind: "student.message",
        data: { title: "Aviso del equipo", body: "El sábado entrenamos juntos.", url: "/app/avisos" },
        createdBy: "00000000-0000-0000-0000-00000000bc01",
        dedupKey: "broadcast:nb1:u1",
      },
      {
        userId: "u2",
        kind: "student.message",
        data: { title: "Aviso del equipo", body: "El sábado entrenamos juntos.", url: "/app/avisos" },
        createdBy: "00000000-0000-0000-0000-00000000bc01",
        dedupKey: "broadcast:nb1:u2",
      },
    ]);
  });

  it("marks the broadcast sent with the count of students it reached, after sending", async () => {
    const calls: [string, number][] = [];
    const { source, studentSender } = fakeBroadcastDeps({
      broadcasts: [broadcast({ audience: { kind: "program", program_id: "p1" } })],
      audiences: { program: ["u1", "u2"] },
      alreadyToday: ["u2"],
      markBroadcastSent: async (id, count) => {
        calls.push([id, count]);
      },
    });
    const summary = await runNotificationSweep({ source, sender: fakeSender(), studentSender, dispatcher: fakeDispatcher(null), now: MORNING });
    expect(summary.broadcasts).toBe(1);
    expect(calls).toEqual([["nb1", 1]]);
  });

  it("skips the students who already received a broadcast message today", async () => {
    const { source, studentSender, sender } = fakeBroadcastDeps({
      broadcasts: [broadcast()],
      audiences: { all: ["u1", "u2"] },
      alreadyToday: ["u1"],
    });
    const summary = await runNotificationSweep({ source, sender: fakeSender(), studentSender, dispatcher: fakeDispatcher(null), now: MORNING });
    expect(summary.broadcasts).toBe(1);
    expect(sender.sent.map((notice) => notice.userId)).toEqual(["u2"]);
  });

  it("sends nothing to a student twice when two broadcasts are due in the same run", async () => {
    const { source, studentSender, sender } = fakeBroadcastDeps({
      broadcasts: [broadcast({ id: "nb1" }), broadcast({ id: "nb2", title: "Segundo aviso" })],
      audiences: { all: ["u1", "u2"] },
    });
    const summary = await runNotificationSweep({ source, sender: fakeSender(), studentSender, dispatcher: fakeDispatcher(null), now: MORNING });
    expect(summary.broadcasts).toBe(2);
    expect(sender.sent.map((notice) => notice.dedupKey)).toEqual(["broadcast:nb1:u1", "broadcast:nb1:u2"]);
  });

  it("keeps the other sections going when the broadcast read fails, and reports it", async () => {
    const source = fakeSource({
      scheduledBroadcasts: async () => {
        throw new Error("scheduled broadcasts read failed");
      },
      welcomeUpdates: async () => [welcomeUpdate()],
    });
    const studentSender = fakeStudentSender();
    const summary = await runNotificationSweep({
      source,
      sender: fakeSender(),
      studentSender,
      dispatcher: fakeDispatcher(null),
      now: MORNING,
    });
    expect(summary.studentWelcome).toBe(1);
    expect(summary.broadcasts).toBe(0);
    expect(summary.errors).toEqual(["broadcasts: scheduled broadcasts read failed"]);
  });

  it("keeps the row scheduled for the retry when marking it sent fails, and reports it", async () => {
    const { source, studentSender } = fakeBroadcastDeps({
      broadcasts: [broadcast()],
      audiences: { all: ["u1"] },
      markBroadcastSent: async () => {
        throw new Error("broadcast sent update failed");
      },
    });
    const summary = await runNotificationSweep({ source, sender: fakeSender(), studentSender, dispatcher: fakeDispatcher(null), now: MORNING });
    // The messages were already sent: the dedup keys keep a retry of the still-scheduled row from
    // recording them twice, and the already-notified students also come out of the day rule.
    expect(summary.broadcasts).toBe(1);
    expect(summary.errors).toEqual(["broadcasts: broadcast sent update failed"]);
  });
});
