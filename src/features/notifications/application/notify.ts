// Record a notice in the inbox and queue one delivery per live device (push-notifications S1, S2,
// S5). Recording never touches the caller's transaction: the caller invokes this after the payment
// or action is already stored, and a push failure leaves the inbox row in place.

import { NOTICES, buildNotice, type NoticeData, type NoticeKind } from "../domain/catalog";
import { cdmxDayStart, pushPlan } from "../domain/schedule";
import type { NotificationDraft, NotificationStore } from "./ports";

export type NotifyDeps = {
  store: NotificationStore;
  now?: () => Date;
};

export type NotifyRequest<K extends NoticeKind> = {
  kind: K;
  data: NoticeData[K];
  recipients: string[];
  dedupKey: string;
  createdBy?: string | null;
};

export type NotifyOutcome = { notifications: number; deliveries: number };

export async function notify<K extends NoticeKind>(
  deps: NotifyDeps,
  request: NotifyRequest<K>,
): Promise<NotifyOutcome> {
  const spec = NOTICES[request.kind];
  const notice = buildNotice(request.kind, request.data);
  const recipients = [...new Set(request.recipients.filter(Boolean))];
  if (recipients.length === 0) return { notifications: 0, deliveries: 0 };

  const drafts: NotificationDraft[] = recipients.map((userId) => ({
    userId,
    audience: spec.audience,
    kind: request.kind,
    title: notice.title,
    body: notice.body,
    url: notice.url,
    priority: spec.priority,
    dedupKey: request.dedupKey,
    data: request.data as Record<string, unknown>,
    createdBy: request.createdBy ?? null,
  }));

  // Counted before inserting: the row this call is about to record has not been pushed yet, so it
  // must not consume its own daily quota. The store only counts notices that queued a delivery, so
  // a notice recorded while the student had no device never eats the quota either.
  const now = (deps.now ?? (() => new Date()))();
  const dayStart = cdmxDayStart(now);
  const pushesToday = new Map<string, number>();
  if (spec.audience === "student" && spec.priority === "normal") {
    for (const userId of recipients) {
      pushesToday.set(userId, await deps.store.countRegularStudentPushes(userId, dayStart));
    }
  }

  const inserted = await deps.store.insertNotifications(drafts);
  if (inserted.length === 0) return { notifications: 0, deliveries: 0 };

  const subscriptions = await deps.store.activeSubscriptions(inserted.map((row) => row.userId));
  const byUser = new Map<string, string[]>();
  for (const subscription of subscriptions) {
    const list = byUser.get(subscription.userId) ?? [];
    list.push(subscription.subscriptionId);
    byUser.set(subscription.userId, list);
  }

  // The daily cap only limits regular pushes to students; the inbox row always stays. The quota is
  // consumed only when a push is really queued: a capped or deviceless notice never eats it.
  const deliveries: { notificationId: string; subscriptionId: string; nextAttemptAt: Date }[] = [];

  for (const row of inserted) {
    const regular = row.audience === "student" && row.priority === "normal";
    let plan = pushPlan(row.audience, row.priority, 0, now);
    if (regular) {
      const count = pushesToday.get(row.userId) ?? 0;
      plan = pushPlan(row.audience, row.priority, count, now);
    }
    if (!plan.push) continue;
    const deviceIds = byUser.get(row.userId) ?? [];
    if (deviceIds.length === 0) continue;
    if (regular) pushesToday.set(row.userId, (pushesToday.get(row.userId) ?? 0) + 1);
    for (const subscriptionId of deviceIds) {
      deliveries.push({ notificationId: row.id, subscriptionId, nextAttemptAt: plan.at });
    }
  }

  if (deliveries.length > 0) await deps.store.insertDeliveries(deliveries);
  return { notifications: inserted.length, deliveries: deliveries.length };
}

// The staff side of S2: every coach and admin is a recipient of an operational notice.
export async function notifyStaff<K extends NoticeKind>(
  deps: NotifyDeps,
  request: Omit<NotifyRequest<K>, "recipients">,
): Promise<NotifyOutcome> {
  const recipients = await deps.store.staffUserIds();
  return notify(deps, { ...request, recipients });
}
