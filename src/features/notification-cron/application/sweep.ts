// The cron sweep (odd/tasks/push-notifications.md T5: S2, S5): dispatch due push deliveries and
// record the staff notices that are due, safe to run every minute because every notice carries a
// dedup key the store upserts with ON CONFLICT DO NOTHING. Sections fail independently: a failing
// one is reported in the summary and never stops the others.

import { formatPrice } from "@/features/enrollment/domain/storefront";
import type { DispatchTotals } from "@/features/notifications/application/dispatch";
import { cdmxDayStart, cdmxInstant, cdmxLocal } from "@/features/notifications/domain/schedule";

import type { CronSource, PushDispatcher, StaffNotice, StaffNoticeSender } from "./ports";

// A slow minute must not flood the staff: at most this many pain notices per run (oldest first).
export const ALERT_NOTICE_CAP = 20;

const DAY_MS = 86_400_000;
const REMINDER_AFTER_MS = DAY_MS;
const ALERT_WINDOW_MS = 2 * DAY_MS;
const REMINDER_MIN_HOUR = 8;
const DISPATCH_LIMIT = 50;

export type SweepSummary = {
  dispatched: number;
  retried: number;
  dropped: number;
  reminders: number;
  alerts: number;
  reviewsDue: number;
  // Why a section did nothing on purpose (VAPID keys missing, still before 08:00).
  skipped: string[];
  // Why a section failed; the run answers 200 so the next minute retries it.
  errors: string[];
};

export type SweepDeps = {
  source: CronSource;
  sender: StaffNoticeSender;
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

// "Lumbar, Cadera y Rodilla" — the same wording the alert inbox shows for several zones.
function listZones(zones: string[]): string {
  if (zones.length <= 1) return zones.join("");
  return `${zones.slice(0, -1).join(", ")} y ${zones[zones.length - 1]!}`;
}

export async function runNotificationSweep(deps: SweepDeps): Promise<SweepSummary> {
  const now = deps.now ?? new Date();
  const summary: SweepSummary = { dispatched: 0, retried: 0, dropped: 0, reminders: 0, alerts: 0, reviewsDue: 0, skipped: [], errors: [] };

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
