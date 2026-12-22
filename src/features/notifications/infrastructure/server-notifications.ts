import "server-only";

import { after } from "next/server";

import { dispatchDue, type DispatchTotals } from "../application/dispatch";
import { notify, notifyStaff, type NotifyRequest } from "../application/notify";
import type { NoticeKind } from "../domain/catalog";
import type { PushSender } from "../application/ports";
import { createSupabaseNotificationStore } from "./supabase-notification-store";
import { createWebPushSender, readWebPushEnv } from "./web-push-sender";

// Null while the VAPID keys are not configured (local dev, or a host without them): notices still
// land in the inbox and deliveries wait instead of being attempted and failed.
export function createPushSender(): PushSender | null {
  const env = readWebPushEnv();
  return env ? createWebPushSender(env) : null;
}

// Record a notice and send the push after the response is already on its way, so a push service
// hiccup never delays or breaks the payment or action that triggered it (push-notifications S5).
export async function sendNotification<K extends NoticeKind>(
  request: NotifyRequest<K>,
): Promise<void> {
  try {
    const store = createSupabaseNotificationStore();
    await notify({ store }, request);
    after(async () => {
      try {
        const sender = createPushSender();
        if (sender) await dispatchDue({ store, sender });
      } catch (error) {
        console.error("[notifications] immediate dispatch failed", error);
      }
    });
  } catch (error) {
    console.error("[notifications] failed to record notice", error);
  }
}

export async function sendStaffNotification<K extends NoticeKind>(
  request: Omit<NotifyRequest<K>, "recipients">,
): Promise<void> {
  try {
    const store = createSupabaseNotificationStore();
    await notifyStaff({ store }, request);
    after(async () => {
      try {
        const sender = createPushSender();
        if (sender) await dispatchDue({ store, sender });
      } catch (error) {
        console.error("[notifications] immediate dispatch failed", error);
      }
    });
  } catch (error) {
    console.error("[notifications] failed to record staff notice", error);
  }
}

// The cron sweep: retries, notices queued for the morning, and anything a crashed request left.
export async function dispatchPending(limit = 50): Promise<DispatchTotals | null> {
  const sender = createPushSender();
  if (!sender) return null;
  const store = createSupabaseNotificationStore();
  return dispatchDue({ store, sender }, { limit });
}
