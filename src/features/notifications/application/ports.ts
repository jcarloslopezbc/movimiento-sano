// Ports of the notifications feature (odd/tasks/push-notifications.md S1, S2, S5). Domain and
// application depend only on these; Supabase and web-push live in infrastructure.

import type { NoticeAudience, NoticePriority } from "../domain/catalog";

// A row written by the server: the inbox row as the store returns what it actually inserted.
export type NotificationDraft = {
  userId: string;
  audience: NoticeAudience;
  kind: string;
  title: string;
  body: string;
  url: string;
  priority: NoticePriority;
  dedupKey: string;
  data: Record<string, unknown>;
  createdBy: string | null;
};

export type NotificationsInserted = {
  id: string;
  userId: string;
  audience: NoticeAudience;
  priority: NoticePriority;
};

export type ClaimedDelivery = {
  deliveryId: string;
  notificationId: string;
  subscriptionId: string;
  attempts: number;
  userId: string;
  audience: NoticeAudience;
  priority: NoticePriority;
  title: string;
  body: string;
  url: string;
  dedupKey: string | null;
  endpoint: string;
  p256dh: string;
  auth: string;
};

export type PushTarget = { endpoint: string; p256dh: string; auth: string };

export type PushMessage = {
  notificationId: string;
  title: string;
  body: string;
  url: string;
  tag: string;
  priority: NoticePriority;
};

export type PushResult =
  | { ok: true }
  | { ok: false; permanent: boolean; statusCode?: number; error: string };

export interface PushSender {
  send(target: PushTarget, message: PushMessage): Promise<PushResult>;
}

export interface NotificationStore {
  // ON CONFLICT (user_id, dedup_key) DO NOTHING: a repeated fact is not recorded twice.
  insertNotifications(drafts: NotificationDraft[]): Promise<NotificationsInserted[]>;
  // Live devices of these users.
  activeSubscriptions(userIds: string[]): Promise<{ subscriptionId: string; userId: string }[]>;
  insertDeliveries(rows: { notificationId: string; subscriptionId: string; nextAttemptAt: Date }[]): Promise<void>;
  claimDueDeliveries(limit: number): Promise<ClaimedDelivery[]>;
  markSent(deliveryId: string, subscriptionId: string, at: Date): Promise<void>;
  markRetry(deliveryId: string, nextAttemptAt: Date, error: string): Promise<void>;
  markFailed(deliveryId: string, error: string): Promise<void>;
  markDropped(deliveryId: string, error: string): Promise<void>;
  disableSubscription(subscriptionId: string, error: string): Promise<void>;
  // Regular (non urgent) pushes this student already got since `since`: only the notices that
  // actually queued at least one delivery count, so a notice recorded with no device never
  // consumes the daily quota (T2 R1-cap-count-semantics).
  countRegularStudentPushes(userId: string, since: Date): Promise<number>;
  staffUserIds(): Promise<string[]>;
}
