// When a notice may ring (odd/tasks/push-notifications.md S1, S5). Students get nothing between
// 21:00 and 08:00 America/Mexico_City except the notices they caused themselves (urgent), and at
// most two regular pushes per day. Staff notices are never held back (L3: "Inmediatos 24/7").
// Pure date maths: the same timezone the database uses (access_today()).

import type { NoticeAudience, NoticePriority } from "./catalog";

// Mexico City dropped daylight saving in 2022: the zone is UTC-6 all year.
const CDMX_OFFSET_HOURS = -6;
export const TIME_ZONE = "America/Mexico_City";

const QUIET_FROM_HOUR = 21;
const QUIET_UNTIL_HOUR = 8;
export const STUDENT_PUSH_PER_DAY = 2;

const parts = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export type CdmxLocal = { year: number; month: number; day: number; hour: number; minute: number };

export function cdmxLocal(now: Date): CdmxLocal {
  const values: Record<string, number> = {};
  for (const part of parts.formatToParts(now)) {
    if (part.type !== "literal") values[part.type] = Number(part.value);
  }
  // hourCycle h23 can still print 24 for midnight in some ICU builds.
  return {
    year: values.year ?? 0,
    month: values.month ?? 0,
    day: values.day ?? 0,
    hour: values.hour === 24 ? 0 : (values.hour ?? 0),
    minute: values.minute ?? 0,
  };
}

// The UTC instant of a Mexico City wall-clock time.
export function cdmxInstant(year: number, month: number, day: number, hour: number, minute = 0): Date {
  return new Date(Date.UTC(year, month - 1, day, hour - CDMX_OFFSET_HOURS, minute, 0, 0));
}

// Midnight of the Mexico City day `now` falls in: the start of the daily cap window.
export function cdmxDayStart(now: Date): Date {
  const local = cdmxLocal(now);
  return cdmxInstant(local.year, local.month, local.day, 0);
}

export function isQuietTime(now: Date): boolean {
  const hour = cdmxLocal(now).hour;
  return hour >= QUIET_FROM_HOUR || hour < QUIET_UNTIL_HOUR;
}

// Earliest moment this notice may ring: right now while it is allowed, or 08:00 Mexico City of the
// same day when the student is inside the quiet window.
export function nextSendTime(now: Date, audience: NoticeAudience, priority: NoticePriority): Date {
  if (audience === "staff" || priority === "urgent") return now;
  if (!isQuietTime(now)) return now;
  const local = cdmxLocal(now);
  if (local.hour >= QUIET_FROM_HOUR) {
    const next = new Date(Date.UTC(local.year, local.month - 1, local.day + 1));
    return cdmxInstant(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), QUIET_UNTIL_HOUR);
  }
  return cdmxInstant(local.year, local.month, local.day, QUIET_UNTIL_HOUR);
}

// Whether a notice rings at all, and when: regular student notices stop ringing after the daily
// cap (the inbox row stays); urgent student notices and everything for the staff always ring.
export function pushPlan(
  audience: NoticeAudience,
  priority: NoticePriority,
  regularPushesToday: number,
  now: Date,
): { push: boolean; at: Date } {
  if (audience === "student" && priority === "normal" && regularPushesToday >= STUDENT_PUSH_PER_DAY) {
    return { push: false, at: now };
  }
  return { push: true, at: nextSendTime(now, audience, priority) };
}
