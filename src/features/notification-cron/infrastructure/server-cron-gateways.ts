import "server-only";

import { dispatchPending, sendStaffNotification } from "@/features/notifications/infrastructure/server-notifications";

import type { PushDispatcher, StaffNotice, StaffNoticeSender } from "../application/ports";

// Records the notice through the notifications glue (inbox first, push right after the response) —
// the same path the payment triggers use, so the cron adds no second way to write a notice.
export function createStaffNoticeSender(): StaffNoticeSender {
  return {
    async send(notice: StaffNotice): Promise<void> {
      await sendStaffNotification({ kind: notice.kind, data: notice.data, dedupKey: notice.dedupKey });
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
