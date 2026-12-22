import type {
  ClaimedDelivery,
  NotificationDraft,
  NotificationStore,
  NotificationsInserted,
} from "./ports";

// In-memory NotificationStore for the application tests: it keeps the same dedup rule (one row per
// user and dedup key) and records every call so the tests can assert what was queued.
export function createFakeStore(options: { staff?: string[]; subscriptions?: { subscriptionId: string; userId: string }[] } = {}) {
  let nextId = 1;
  const notifications: (NotificationDraft & { id: string })[] = [];
  const deliveries: {
    notificationId: string;
    subscriptionId: string;
    nextAttemptAt: Date;
  }[] = [];
  const calls = {
    sent: [] as { deliveryId: string; subscriptionId: string; at: Date }[],
    retried: [] as { deliveryId: string; nextAttemptAt: Date; error: string }[],
    failed: [] as { deliveryId: string; error: string }[],
    dropped: [] as { deliveryId: string; error: string }[],
    disabled: [] as string[],
  };
  let claimed: ClaimedDelivery[] = [];
  let regularToday: Record<string, number> = {};

  const store: NotificationStore = {
    async insertNotifications(drafts: NotificationDraft[]): Promise<NotificationsInserted[]> {
      const inserted: NotificationsInserted[] = [];
      for (const draft of drafts) {
        if (notifications.some((n) => n.userId === draft.userId && n.dedupKey === draft.dedupKey)) continue;
        const id = `n-${nextId++}`;
        notifications.push({ ...draft, id });
        inserted.push({ id, userId: draft.userId, audience: draft.audience, priority: draft.priority });
      }
      return inserted;
    },
    async activeSubscriptions(userIds: string[]) {
      return (options.subscriptions ?? []).filter((s) => userIds.includes(s.userId));
    },
    async insertDeliveries(rows) {
      deliveries.push(...rows);
    },
    async claimDueDeliveries() {
      const rows = claimed;
      claimed = [];
      return rows;
    },
    async markSent(deliveryId, subscriptionId, at) {
      calls.sent.push({ deliveryId, subscriptionId, at });
    },
    async markRetry(deliveryId, nextAttemptAt, error) {
      calls.retried.push({ deliveryId, nextAttemptAt, error });
    },
    async markFailed(deliveryId, error) {
      calls.failed.push({ deliveryId, error });
    },
    async markDropped(deliveryId, error) {
      calls.dropped.push({ deliveryId, error });
    },
    async disableSubscription(subscriptionId) {
      calls.disabled.push(subscriptionId);
    },
    async countRegularStudentPushes(userId) {
      return regularToday[userId] ?? 0;
    },
    async staffUserIds() {
      return options.staff ?? [];
    },
  };

  return {
    store,
    notifications,
    deliveries,
    calls,
    setClaimed: (rows: ClaimedDelivery[]) => {
      claimed = rows;
    },
    setRegularToday: (counts: Record<string, number>) => {
      regularToday = counts;
    },
  };
}

export function claimedDelivery(overrides: Partial<ClaimedDelivery> = {}): ClaimedDelivery {
  return {
    deliveryId: "d-1",
    notificationId: "n-1",
    subscriptionId: "s-1",
    attempts: 1,
    userId: "u-1",
    audience: "staff",
    priority: "urgent",
    title: "Nueva venta",
    body: "Fuerza · $1,200 · ana@example.com",
    url: "/admin/pagos",
    dedupKey: "sale:p-1",
    endpoint: "https://push.example/device-1",
    p256dh: "BP5s1o1Fr6xkz9pQmvq1oMOq4Vd0o2Yb8jJ7xKcKkq0o1n2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p7q8r9s0t",
    auth: "auth-1-0123456789",
    ...overrides,
  };
}
