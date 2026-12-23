import "server-only";

import {
  dispatchPending,
  sendNotification,
  sendStaffNotification,
} from "@/features/notifications/infrastructure/server-notifications";

import type { PushDispatcher, StaffNotice, StaffNoticeSender, StudentNotice, StudentNoticeSender } from "../application/ports";

// Records the notice through the notifications glue (inbox first, push right after the response) —
// the same path the payment triggers use, so the cron adds no second way to write a notice.
export function createStaffNoticeSender(): StaffNoticeSender {
  return {
    async send(notice: StaffNotice): Promise<void> {
      await sendStaffNotification({ kind: notice.kind, data: notice.data, dedupKey: notice.dedupKey });
    },
  };
}

// The student calendar and membership notices (T7a: S1): recorded for her user id through the same
// `sendNotification` path the payment triggers use — inbox first, push queued by the regular
// quiet-hours and daily-cap rules. The broadcast message (T9a: S3) is the one cron notice that
// carries `createdBy`: the inbox row records who sent it.
export function createStudentNoticeSender(): StudentNoticeSender {
  return {
    async send(notice: StudentNotice): Promise<void> {
      await sendNotification({
        kind: notice.kind,
        data: notice.data,
        recipients: [notice.userId],
        dedupKey: notice.dedupKey,
        ...(notice.kind === "student.message" ? { createdBy: notice.createdBy ?? null } : {}),
      });
    },
  };
}

// The delivery sweep: retries, morning queue and anything a crashed request left. Null while the
// VAPID keys are missing — the summary reports it as skipped instead of claiming deliveries.
export function createPushDispatcher(): PushDispatcher {
  return {
    async dispatch(limit?: number) {
      return dispatchPending(limit ?? 50);
    },
  };
}
