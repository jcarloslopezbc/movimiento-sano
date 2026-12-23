// The cron sweep (odd/tasks/push-notifications.md T5: S2, S5; T7a: S1; T9a: S3): dispatch due push
// deliveries, record the staff notices that are due and the student calendar/membership notices,
// and deliver the scheduled broadcasts. Safe to run every minute because every notice carries a
// dedup key the store upserts with ON CONFLICT DO NOTHING. Sections fail independently: a failing
// one is reported in the summary and never stops the others.

import { formatPrice } from "@/features/enrollment/domain/storefront";
import type { DispatchTotals } from "@/features/notifications/application/dispatch";
import { cdmxDayStart, cdmxInstant, cdmxLocal } from "@/features/notifications/domain/schedule";

import type { CronSource, PushDispatcher, StaffNotice, StaffNoticeSender, StudentNotice, StudentNoticeSender } from "./ports";

// A slow minute must not flood the staff: at most this many pain notices per run (oldest first).
export const ALERT_NOTICE_CAP = 20;

// Active enrollments the week-done section evaluates per run (T7b: S1), oldest students first; the
// rest wait for the next runs. Bounded so a crowded program cannot stretch the minute sweep.
export const WEEK_DONE_BATCH = 100;
// Finished enrollments the block-finished section reads per run (T7b: S1), same bound.
export const FINISHED_BLOCKS_BATCH = 100;

// Due scheduled broadcasts the broadcast section processes per run (T9a: S3), oldest first; the
// rest wait for the next runs. Bounded so a backlog cannot stretch the minute sweep.
export const BROADCASTS_BATCH = 20;

const DAY_MS = 86_400_000;
const REMINDER_AFTER_MS = DAY_MS;
const ALERT_WINDOW_MS = 2 * DAY_MS;
// A pending transfer of a signed-in student gets its one-time notice after this (T7a: S1).
export const STUDENT_TRANSFER_AFTER_MS = 2 * DAY_MS;
// A paid review still waiting for her video after this gets its one-time reminder (T7c: S1).
export const REVIEW_UPLOAD_AFTER_MS = 2 * DAY_MS;
// Only answers within the last week fire, so answers from before the rule never arrive in a burst
// (T7c: S1).
export const REVIEW_ANSWER_WINDOW_MS = 7 * DAY_MS;
// Only weeks that became published within the last 24 h fire (T7b2: S1), so adding the rule never
// announces every week ever published.
export const WEEK_PUBLISHED_WINDOW_MS = DAY_MS;
const REMINDER_MIN_HOUR = 8;
const DISPATCH_LIMIT = 50;

export type SweepSummary = {
  dispatched: number;
  retried: number;
  dropped: number;
  reminders: number;
  alerts: number;
  reviewsDue: number;
  // Student calendar and membership notices created this run (T7a: S1).
  studentStarts: number;
  studentWelcome: number;
  studentMemberships: number;
  studentTransfers: number;
  // Student week and block notices created this run (T7b: S1).
  studentWeeks: number;
  studentBlocks: number;
  // Student week-published notices created this run (T7b2: S1).
  studentWeeksPublished: number;
  // Student review notices created this run (T7c: S1).
  studentReviewUploads: number;
  studentReviewAnswers: number;
  // Broadcast messages processed this run (T9a: S3): every send the sweep attempted for due
  // broadcasts, dedup dropped or not.
  broadcasts: number;
  // Why a section did nothing on purpose (VAPID keys missing, still before 08:00).
  skipped: string[];
  // Why a section failed; the run answers 200 so the next minute retries it.
  errors: string[];
};

export type SweepDeps = {
  source: CronSource;
  sender: StaffNoticeSender;
  studentSender: StudentNoticeSender;
  dispatcher: PushDispatcher;
  now?: Date;
};

// Mexico City day of an instant (YYYY-MM-DD), from the same local-time helper the database's
// access_today() agrees with; never the UTC date.
export function cdmxDateKey(at: Date): string {
  const local = cdmxLocal(at);
  const two = (value: number) => String(value).padStart(2, "0");
  return `${local.year}-${two(local.month)}-${two(local.day)}`;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// "15 de enero" — the wording the membership notice shows for the end date (T7a: S1). Formatted in
// UTC because the day is already a Mexico City calendar day (YYYY-MM-DD).
const EXPIRY_DAY = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", timeZone: "UTC" });

function formatEndDay(isoDay: string): string {
  return EXPIRY_DAY.format(new Date(`${isoDay}T00:00:00Z`));
}

// The enrollment days the program-start section reads: today and tomorrow in Mexico City.
// Infrastructure reuses it so the SQL bounds cannot drift from the filter in the sweep.
export function programStartWindow(now: Date): { today: string; tomorrow: string } {
  const local = cdmxLocal(now);
  return {
    today: cdmxDateKey(now),
    tomorrow: cdmxDateKey(cdmxInstant(local.year, local.month, local.day + 1, 12)),
  };
}

// The membership days the section reads: yesterday (the ended notice) through today + 7 (the
// expiring window, inclusive). Infrastructure reuses it so the SQL bounds cannot drift.
export function membershipWindow(now: Date): { yesterday: string; firstDay: string; lastDay: string } {
  const local = cdmxLocal(now);
  return {
    yesterday: cdmxDateKey(cdmxInstant(local.year, local.month, local.day - 1, 12)),
    firstDay: cdmxDateKey(now),
    lastDay: cdmxDateKey(cdmxInstant(local.year, local.month, local.day + 7, 12)),
  };
}

// The instant a pending transfer must be older than to reach the student notice. Infrastructure
// reuses it so the SQL bound cannot drift from the filter in the sweep.
export function studentTransferCutoff(now: Date): Date {
  return new Date(now.getTime() - STUDENT_TRANSFER_AFTER_MS);
}

// The day a finished block becomes noticeable (T7b: S1): the day after her last week must be over,
// so the cutoff is yesterday in Mexico City. Infrastructure reuses it so the SQL bound cannot
// drift from the filter in the sweep.
export function blockFinishedWindow(now: Date): { cutoff: string } {
  const local = cdmxLocal(now);
  return { cutoff: cdmxDateKey(cdmxInstant(local.year, local.month, local.day - 1, 12)) };
}

// The instant a paid review's missing video becomes noticeable (T7c: S1): 48 h after the payment
// was confirmed. Infrastructure reuses it so the SQL bound cannot drift from the filter in the
// sweep.
export function reviewUploadCutoff(now: Date): Date {
  return new Date(now.getTime() - REVIEW_UPLOAD_AFTER_MS);
}

// The oldest answer the answered-review section reads (T7c: S1): the start of the 7-day window.
// Infrastructure reuses it so the SQL bound cannot drift from the filter in the sweep.
export function reviewAnsweredSince(now: Date): Date {
  return new Date(now.getTime() - REVIEW_ANSWER_WINDOW_MS);
}

// The oldest stamp the week-published section reads (T7b2: S1): the start of the 24 h window.
// Infrastructure reuses it so the SQL bound cannot drift from the filter in the sweep.
export function weekPublishedCutoff(now: Date): Date {
  return new Date(now.getTime() - WEEK_PUBLISHED_WINDOW_MS);
}

// "Lumbar, Cadera y Rodilla" — the same wording the alert inbox shows for several zones.
function listZones(zones: string[]): string {
  if (zones.length <= 1) return zones.join("");
  return `${zones.slice(0, -1).join(", ")} y ${zones[zones.length - 1]!}`;
}

export async function runNotificationSweep(deps: SweepDeps): Promise<SweepSummary> {
  const now = deps.now ?? new Date();
  const summary: SweepSummary = {
    dispatched: 0,
    retried: 0,
    dropped: 0,
    reminders: 0,
    alerts: 0,
    reviewsDue: 0,
    studentStarts: 0,
    studentWelcome: 0,
    studentMemberships: 0,
    studentTransfers: 0,
    studentWeeks: 0,
    studentBlocks: 0,
    studentWeeksPublished: 0,
    studentReviewUploads: 0,
    studentReviewAnswers: 0,
    broadcasts: 0,
    skipped: [],
    errors: [],
  };

  // (a) Deliveries that are due: retries, notices queued for the morning and anything a crashed
  // request left. Null means the VAPID keys are missing — nothing is claimed as delivered then.
  try {
    const totals: DispatchTotals | null = await deps.dispatcher.dispatch(DISPATCH_LIMIT);
    if (totals === null) {
      summary.skipped.push("push delivery: VAPID keys are not configured, notices wait in the inbox");
    } else {
      summary.dispatched = totals.sent;
      summary.retried = totals.retried;
      summary.dropped = totals.dropped;
    }
  } catch (error) {
    summary.errors.push(`dispatch: ${message(error)}`);
  }

  const local = cdmxLocal(now);

  // (b) Transfers unresolved for more than 24 h: one reminder per payment per Mexico City day,
  // held back before 08:00 so it lands with the morning sweep instead of at midnight.
  try {
    if (local.hour < REMINDER_MIN_HOUR) {
      summary.skipped.push(`transfer reminders wait until 08:00 Mexico City (now ${String(local.hour).padStart(2, "0")}:${String(local.minute).padStart(2, "0")})`);
    } else {
      const cutoff = new Date(now.getTime() - REMINDER_AFTER_MS);
      const transfers = (await deps.source.pendingTransfers()).filter((row) => row.createdAt < cutoff);
      const day = cdmxDateKey(now);
      for (const row of transfers) {
        const days = Math.max(1, Math.floor((now.getTime() - row.createdAt.getTime()) / DAY_MS));
        const notice: StaffNotice = {
          kind: "staff.transfer_reminder",
          data: { reference: row.reference, amount: formatPrice(row.amountMxn), email: row.buyer, days },
          dedupKey: `transfer-reminder:${row.id}:${day}`,
        };
        await deps.sender.send(notice);
        summary.reminders += 1;
      }
    }
  } catch (error) {
    summary.errors.push(`reminders: ${message(error)}`);
  }

  // (c) Pain alerts still open or acknowledged and reported in the last 48 h: one notice per alert,
  // ever, so the minute-by-minute scan stays safe.
  try {
    const since = new Date(now.getTime() - ALERT_WINDOW_MS);
    const alerts = (await deps.source.painAlerts())
      .filter((row) => row.createdAt >= since)
      .slice(0, ALERT_NOTICE_CAP);
    for (const row of alerts) {
      const notice: StaffNotice = {
        kind: "staff.pain_reported",
        data: { student: row.student, zones: listZones(row.zones) },
        dedupKey: `alert:${row.id}`,
      };
      await deps.sender.send(notice);
      summary.alerts += 1;
    }
  } catch (error) {
    summary.errors.push(`alerts: ${message(error)}`);
  }

  // (d) Technique reviews still `submitted` whose due date falls today or tomorrow in Mexico City.
  try {
    const todayKey = cdmxDateKey(now);
    const tomorrow = cdmxInstant(local.year, local.month, local.day + 1, 12);
    const tomorrowKey = cdmxDateKey(tomorrow);
    const reviews = (await deps.source.submittedReviews()).filter(
      (row) => row.dueAt !== null && [todayKey, tomorrowKey].includes(cdmxDateKey(row.dueAt)),
    );
    for (const row of reviews) {
      const notice: StaffNotice = {
        kind: "staff.review_due",
        data: { student: row.student, exercise: row.exercise ?? "—" },
        dedupKey: `review-due:${row.id}`,
      };
      await deps.sender.send(notice);
      summary.reviewsDue += 1;
    }
  } catch (error) {
    summary.errors.push(`reviewsDue: ${message(error)}`);
  }

  // (e) Program starts (T7a: S1): "ya está abierto" on the day itself, "se abre mañana" the day
  // before; one notice per enrollment, ever, thanks to the dedup key.
  try {
    const { today, tomorrow } = programStartWindow(now);
    const starts = await deps.source.programStarts(now);
    for (const row of starts) {
      const when = row.startsOn === today ? "today" : row.startsOn === tomorrow ? "tomorrow" : null;
      if (!when) continue;
      const notice: StudentNotice = {
        userId: row.userId,
        kind: "student.program_start",
        data: { program: row.programTitle, when },
        dedupKey: when === "today" ? `program-start:${row.enrollmentId}` : `program-start-tomorrow:${row.enrollmentId}`,
      };
      await deps.studentSender.send(notice);
      summary.studentStarts += 1;
    }
  } catch (error) {
    summary.errors.push(`studentStarts: ${message(error)}`);
  }

  // (f) Welcome updates (T7a: S1): the program's welcome changed after her last visit, so there is
  // something new to read before she trains. The timestamp in the key makes a later edit a new
  // notice instead of swallowing it.
  try {
    const updates = await deps.source.welcomeUpdates();
    for (const row of updates) {
      const notice: StudentNotice = {
        userId: row.userId,
        kind: "student.welcome_new",
        data: { program: row.programTitle },
        dedupKey: `welcome:${row.programId}:${row.welcomeUpdatedAt}`,
      };
      await deps.studentSender.send(notice);
      summary.studentWelcome += 1;
    }
  } catch (error) {
    summary.errors.push(`studentWelcome: ${message(error)}`);
  }

  // (g) Membership deadlines (T7a: S1): running out within 7 days (skipped while a subscription
  // renews itself) and ended yesterday — the last day of access still counts as expiring, not ended.
  try {
    const { yesterday, firstDay, lastDay } = membershipWindow(now);
    const memberships = await deps.source.membershipsEnding(now);
    for (const row of memberships) {
      if (row.endsOn === yesterday) {
        const notice: StudentNotice = {
          userId: row.userId,
          kind: "student.membership_ended",
          data: { plan: row.planTitle },
          dedupKey: `membership-ended:${row.membershipId}:${row.endsOn}`,
        };
        await deps.studentSender.send(notice);
        summary.studentMemberships += 1;
      } else if (!row.autoRenew && row.endsOn >= firstDay && row.endsOn <= lastDay) {
        const notice: StudentNotice = {
          userId: row.userId,
          kind: "student.membership_expiring",
          data: { plan: row.planTitle, date: formatEndDay(row.endsOn) },
          dedupKey: `membership-expiring:${row.membershipId}:${row.endsOn}`,
        };
        await deps.studentSender.send(notice);
        summary.studentMemberships += 1;
      }
    }
  } catch (error) {
    summary.errors.push(`studentMemberships: ${message(error)}`);
  }

  // (h) Pending transfers of signed-in students (T7a: S1): one notice per payment, ever, at 48 h —
  // the guest path already told staff; this is the student's "sigue pendiente".
  try {
    const cutoff = studentTransferCutoff(now);
    const transfers = (await deps.source.pendingStudentTransfers(now)).filter((row) => row.createdAt < cutoff);
    for (const row of transfers) {
      const notice: StudentNotice = {
        userId: row.userId,
        kind: "student.transfer_pending",
        data: { reference: row.reference, amount: formatPrice(row.amountMxn) },
        dedupKey: `transfer-pending-student:${row.id}`,
      };
      await deps.studentSender.send(notice);
      summary.studentTransfers += 1;
    }
  } catch (error) {
    summary.errors.push(`studentTransfers: ${message(error)}`);
  }

  // (i) Week done (T7b: S1): one combined notice for the check-in and the step to the next week, so
  // a finished week costs at most one of her two regular pushes of the day (L10). With nothing to
  // advance to and the check-in answered there is nothing left to ask of her: nothing is sent.
  try {
    const candidates = await deps.source.weekDoneCandidates(now);
    for (const row of candidates) {
      if (!row.weekDone) continue;
      if (!row.next && row.checkinDone) continue;
      const notice: StudentNotice = {
        userId: row.userId,
        kind: "student.week_done",
        data: { week: row.week, next: row.next, checkinDone: row.checkinDone },
        dedupKey: `week-done:${row.enrollmentId}:${row.blockPosition}:${row.week}`,
      };
      await deps.studentSender.send(notice);
      summary.studentWeeks += 1;
    }
  } catch (error) {
    summary.errors.push(`studentWeeks: ${message(error)}`);
  }

  // (j) Block finished (T7b: S1): a program sold by progress that finished yesterday or earlier
  // (Mexico City), with no other active enrollment of that program and a block left to buy — her
  // cue to purchase. One notice per finished enrollment, ever, thanks to the dedup key.
  try {
    const { cutoff } = blockFinishedWindow(now);
    const rows = (await deps.source.finishedBlocks(now)).filter(
      (row) => row.finishedOn <= cutoff && !row.otherActiveEnrollment && row.nextBlock !== null,
    );
    for (const row of rows) {
      const notice: StudentNotice = {
        userId: row.userId,
        kind: "student.block_finished",
        data: { program: row.programTitle },
        dedupKey: `block-finished:${row.enrollmentId}`,
      };
      await deps.studentSender.send(notice);
      summary.studentBlocks += 1;
    }
  } catch (error) {
    summary.errors.push(`studentBlocks: ${message(error)}`);
  }

  // (k) Review upload reminder (T7c: S1): a paid review still `awaiting_upload` 48 h after the
  // payment was confirmed — her cue to upload the video. One notice per review, ever, thanks to
  // the dedup key; the sweep re-checks the cutoff so the rule stays unit-tested here.
  try {
    const cutoff = reviewUploadCutoff(now);
    const reviews = (await deps.source.awaitingUploadReviews(now)).filter((row) => row.paidAt < cutoff);
    for (const row of reviews) {
      const notice: StudentNotice = {
        userId: row.userId,
        kind: "student.review_upload_reminder",
        data: { exercise: row.exercise },
        dedupKey: `review-upload:${row.id}`,
      };
      await deps.studentSender.send(notice);
      summary.studentReviewUploads += 1;
    }
  } catch (error) {
    summary.errors.push(`studentReviewUploads: ${message(error)}`);
  }

  // (l) Review answered (T7c: S1): Laura's answer already went out by email; this push is the bell.
  // Only answers within the last 7 days fire, so answers from before the rule never arrive in a
  // burst; one notice per review, ever, thanks to the dedup key.
  try {
    const since = reviewAnsweredSince(now);
    const reviews = (await deps.source.answeredReviews(now)).filter((row) => row.answeredAt >= since);
    for (const row of reviews) {
      const notice: StudentNotice = {
        userId: row.userId,
        kind: "student.review_answered",
        data: { exercise: row.exercise },
        dedupKey: `review-answered:${row.id}`,
      };
      await deps.studentSender.send(notice);
      summary.studentReviewAnswers += 1;
    }
  } catch (error) {
    summary.errors.push(`studentReviewAnswers: ${message(error)}`);
  }

  // (m) Week published (T7b2: S1): the week she is currently on in her program just became
  // published — her cue that she can train it now. Only stamps inside the last 24 h fire, only for
  // weeks that are actually readable (the source carries the `program_week_published` gate), and
  // one notice per week and student, ever, thanks to the dedup key; the sweep re-checks the window
  // so the rule stays unit-tested here.
  try {
    const cutoff = weekPublishedCutoff(now);
    const rows = (await deps.source.weekPublishedCandidates(now)).filter(
      (row) => row.publishedAt >= cutoff && row.readable,
    );
    for (const row of rows) {
      const notice: StudentNotice = {
        userId: row.userId,
        kind: "student.week_published",
        data: { week: row.week },
        dedupKey: `week-published:${row.weekId}:${row.userId}`,
      };
      await deps.studentSender.send(notice);
      summary.studentWeeksPublished += 1;
    }
  } catch (error) {
    summary.errors.push(`studentWeeksPublished: ${message(error)}`);
  }

  // (n) Broadcasts (T9a: S3): every scheduled broadcast that is due now goes to its audience as a
  // `student.message`, at most one per student per Mexico City day: the source answers who
  // already received a broadcast message since the day start and those students are skipped (the
  // read happens per broadcast, so two broadcasts due in the same run never double-send). The
  // dedup key `broadcast:<id>:<user_id>` keeps a repeated run — or the retry after a failed
  // mark-sent, which leaves the row scheduled on purpose — from recording the same message twice:
  // the already-notified students come out empty from the store's upsert. Then the broadcast is
  // marked sent with how many students this run reached (the sender records who wrote it).
  try {
    const dayStart = cdmxDayStart(now);
    for (const broadcast of await deps.source.scheduledBroadcasts(now)) {
      const alreadyToday = new Set(await deps.source.broadcastedTodaySince(dayStart));
      const recipients = (await deps.source.broadcastAudience(broadcast.audience)).filter((userId) => !alreadyToday.has(userId));
      for (const userId of recipients) {
        const notice: StudentNotice = {
          userId,
          kind: "student.message",
          data: { title: broadcast.title, body: broadcast.body, url: broadcast.url },
          createdBy: broadcast.createdBy,
          dedupKey: `broadcast:${broadcast.id}:${userId}`,
        };
        await deps.studentSender.send(notice);
        summary.broadcasts += 1;
      }
      await deps.source.markBroadcastSent(broadcast.id, recipients.length);
    }
  } catch (error) {
    summary.errors.push(`broadcasts: ${message(error)}`);
  }

  return summary;
}

// The window the reviews query reads: from the start of today's Mexico City day to the start of the
// day after tomorrow, so only reviews due today or tomorrow reach the sweep. Infrastructure reuses
// it so the SQL bounds cannot drift from the filter above.
export function reviewWindow(now: Date): { from: Date; until: Date } {
  const start = cdmxDayStart(now);
  const local = cdmxLocal(start);
  return { from: start, until: cdmxInstant(local.year, local.month, local.day + 2, 0) };
}
