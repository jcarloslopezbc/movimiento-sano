// Deliver (or schedule a retry of) the push notices that are due (push-notifications S5). Rows are
// claimed with a two-minute lease by the database, so the send after a response and the cron sweep
// never push the same notice twice.

import type { NotificationStore, PushMessage, PushSender } from "./ports";

// Five attempts spanning a couple of hours, then the delivery is marked failed for good.
export const MAX_ATTEMPTS = 5;
const BACKOFF_MINUTES = [1, 5, 30, 120, 480];

export type DispatchDeps = {
  store: NotificationStore;
  sender: PushSender;
  now?: () => Date;
};

export type DispatchTotals = { sent: number; retried: number; failed: number; dropped: number };

export async function dispatchDue(
  deps: DispatchDeps,
  options: { limit?: number } = {},
): Promise<DispatchTotals> {
  const claimed = await deps.store.claimDueDeliveries(options.limit ?? 25);
  const totals: DispatchTotals = { sent: 0, retried: 0, failed: 0, dropped: 0 };
  const clock = deps.now ?? (() => new Date());

  for (const delivery of claimed) {
    const message: PushMessage = {
      notificationId: delivery.notificationId,
      title: delivery.title,
      body: delivery.body,
      url: delivery.url,
      tag: delivery.dedupKey ?? delivery.notificationId,
      priority: delivery.priority,
    };
    const result = await deps.sender.send(
      { endpoint: delivery.endpoint, p256dh: delivery.p256dh, auth: delivery.auth },
      message,
    );
    const now = clock();

    if (result.ok) {
      await deps.store.markSent(delivery.deliveryId, delivery.subscriptionId, now);
      totals.sent += 1;
      continue;
    }
    // 404/410: the device revoked the subscription (uninstalled, cleared data, signed out).
    if (result.permanent) {
      await deps.store.markDropped(delivery.deliveryId, result.error);
      await deps.store.disableSubscription(delivery.subscriptionId, result.error);
      totals.dropped += 1;
      continue;
    }
    if (delivery.attempts >= MAX_ATTEMPTS) {
      await deps.store.markFailed(delivery.deliveryId, result.error);
      totals.failed += 1;
      continue;
    }
    const minutes = BACKOFF_MINUTES[Math.min(delivery.attempts - 1, BACKOFF_MINUTES.length - 1)] ?? 480;
    await deps.store.markRetry(
      delivery.deliveryId,
      new Date(now.getTime() + minutes * 60_000),
      result.error,
    );
    totals.retried += 1;
  }

  return totals;
}
