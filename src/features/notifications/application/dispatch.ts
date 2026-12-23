// Deliver (or schedule a retry of) the push notices that are due (push-notifications S5). Rows are
// claimed with a ten-minute lease by the database, so the send after a response and the cron sweep
// never push the same notice twice while a batch of up to 50 sequential sends is still running.

import type { NotificationStore, PushMessage, PushResult, PushSender } from "./ports";

// Five attempts spanning a couple of hours, then the delivery is marked failed for good.
export const MAX_ATTEMPTS = 5;
const BACKOFF_MINUTES = [1, 5, 30, 120, 480];

export type DispatchDeps = {
  store: NotificationStore;
  sender: PushSender;
  now?: () => Date;
};

export type DispatchTotals = { sent: number; retried: number; failed: number; dropped: number };

// What the push service answered decides the recording: sent, dropped (404/410, the device is
// gone), failed for good, or retried later with the same backoff as before.
type Outcome =
  | { kind: "sent" }
  | { kind: "dropped"; error: string }
  | { kind: "failed"; error: string }
  | { kind: "retried"; error: string; nextAttemptAt: Date };

function outcomeOf(delivery: { attempts: number }, result: PushResult, now: Date): Outcome {
  if (result.ok) return { kind: "sent" };
  // 404/410: the device revoked the subscription (uninstalled, cleared data, signed out).
  if (result.permanent) return { kind: "dropped", error: result.error };
  if (delivery.attempts >= MAX_ATTEMPTS) return { kind: "failed", error: result.error };
  const minutes = BACKOFF_MINUTES[Math.min(delivery.attempts - 1, BACKOFF_MINUTES.length - 1)] ?? 480;
  return { kind: "retried", error: result.error, nextAttemptAt: new Date(now.getTime() + minutes * 60_000) };
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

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
    let result: PushResult;
    try {
      result = await deps.sender.send(
        { endpoint: delivery.endpoint, p256dh: delivery.p256dh, auth: delivery.auth },
        message,
      );
    } catch (error) {
      // A sender that throws instead of answering { ok: false } is a temporary failure: the same
      // retry path and backoff as a 5xx, with the throw's text recorded as the delivery's error.
      result = { ok: false, permanent: false, error: errorText(error) };
    }

    const now = clock();
    const outcome = outcomeOf(delivery, result, now);
    try {
      if (outcome.kind === "sent") {
        await deps.store.markSent(delivery.deliveryId, delivery.subscriptionId, now);
      } else if (outcome.kind === "dropped") {
        await deps.store.markDropped(delivery.deliveryId, outcome.error);
        await deps.store.disableSubscription(delivery.subscriptionId, outcome.error);
      } else if (outcome.kind === "failed") {
        await deps.store.markFailed(delivery.deliveryId, outcome.error);
      } else {
        await deps.store.markRetry(delivery.deliveryId, outcome.nextAttemptAt, outcome.error);
      }
    } catch (error) {
      // Recording the outcome is not allowed to abort the batch (T2 R4-003): the rest of the
      // deliveries still go out, the totals keep describing the pushes that really happened, and
      // this delivery's lease makes it due again so nothing is silently lost.
      console.error(`[notifications] delivery ${delivery.deliveryId}: recording the push outcome failed`, error);
    }
    totals[outcome.kind === "retried" ? "retried" : outcome.kind] += 1;
  }

  return totals;
}
