import "server-only";

import { createServiceSupabase } from "@/shared/infrastructure/supabase/service";

import type {
  ClaimedDelivery,
  NotificationDraft,
  NotificationStore,
  NotificationsInserted,
} from "../application/ports";

// Service-role adapter: RLS does not apply here, which is why every write below is a fixed,
// reviewed statement and the notification_deliveries/push_subscriptions RPCs own the invariants.
export function createSupabaseNotificationStore(): NotificationStore {
  const supabase = createServiceSupabase();

  return {
    async insertNotifications(drafts: NotificationDraft[]) {
      if (drafts.length === 0) return [];
      // ignoreDuplicates: ON CONFLICT (user_id, dedup_key) DO NOTHING; only new rows come back.
      const { data, error } = await supabase
        .from("notifications")
        .upsert(
          drafts.map((draft) => ({
            user_id: draft.userId,
            audience: draft.audience,
            kind: draft.kind,
            title: draft.title,
            body: draft.body,
            url: draft.url,
            priority: draft.priority,
            dedup_key: draft.dedupKey,
            data: draft.data,
            created_by: draft.createdBy,
          })),
          { onConflict: "user_id,dedup_key", ignoreDuplicates: true },
        )
        .select("id, user_id, audience, priority");
      if (error) throw new Error(`notifications insert failed: ${error.message}`);
      return (data ?? []).map((row) => ({
        id: row.id as string,
        userId: row.user_id as string,
        audience: row.audience as NotificationsInserted["audience"],
        priority: row.priority as NotificationsInserted["priority"],
      }));
    },

    async activeSubscriptions(userIds: string[]) {
      if (userIds.length === 0) return [];
      const { data, error } = await supabase
        .from("push_subscriptions")
        .select("id, user_id")
        .in("user_id", userIds)
        .is("disabled_at", null);
      if (error) throw new Error(`subscriptions read failed: ${error.message}`);
      return (data ?? []).map((row) => ({
        subscriptionId: row.id as string,
        userId: row.user_id as string,
      }));
    },

    async insertDeliveries(rows) {
      if (rows.length === 0) return;
      const { error } = await supabase.from("notification_deliveries").upsert(
        rows.map((row) => ({
          notification_id: row.notificationId,
          subscription_id: row.subscriptionId,
          next_attempt_at: row.nextAttemptAt.toISOString(),
        })),
        { onConflict: "notification_id,subscription_id", ignoreDuplicates: true },
      );
      if (error) throw new Error(`deliveries insert failed: ${error.message}`);
    },

    async claimDueDeliveries(limit: number) {
      const { data, error } = await supabase.rpc("claim_notification_deliveries", { p_limit: limit });
      if (error) throw new Error(`deliveries claim failed: ${error.message}`);
      return ((data ?? []) as Record<string, unknown>[]).map(
        (row): ClaimedDelivery => ({
          deliveryId: row.delivery_id as string,
          notificationId: row.notification_id as string,
          subscriptionId: row.subscription_id as string,
          attempts: row.attempts as number,
          userId: row.user_id as string,
          audience: row.audience as ClaimedDelivery["audience"],
          priority: row.priority as ClaimedDelivery["priority"],
          title: row.title as string,
          body: row.body as string,
          url: row.url as string,
          dedupKey: (row.dedup_key as string | null) ?? null,
          endpoint: row.endpoint as string,
          p256dh: row.p256dh as string,
          auth: row.auth as string,
        }),
      );
    },

    async markSent(deliveryId, subscriptionId, at) {
      const stamp = at.toISOString();
      const { error } = await supabase
        .from("notification_deliveries")
        .update({ status: "sent", sent_at: stamp, last_error: null, updated_at: stamp })
        .eq("id", deliveryId);
      if (error) throw new Error(`delivery sent update failed: ${error.message}`);
      const { error: subscriptionError } = await supabase
        .from("push_subscriptions")
        .update({ last_success_at: stamp, failure_count: 0 })
        .eq("id", subscriptionId);
      if (subscriptionError) throw new Error(`subscription touch failed: ${subscriptionError.message}`);
    },

    async markRetry(deliveryId, nextAttemptAt, errorText) {
      const { error } = await supabase
        .from("notification_deliveries")
        .update({
          next_attempt_at: nextAttemptAt.toISOString(),
          last_error: errorText.slice(0, 500),
          updated_at: new Date().toISOString(),
        })
        .eq("id", deliveryId);
      if (error) throw new Error(`delivery retry update failed: ${error.message}`);
    },

    async markFailed(deliveryId, errorText) {
      const { error } = await supabase
        .from("notification_deliveries")
        .update({ status: "failed", last_error: errorText.slice(0, 500), updated_at: new Date().toISOString() })
        .eq("id", deliveryId);
      if (error) throw new Error(`delivery failed update failed: ${error.message}`);
    },

    async markDropped(deliveryId, errorText) {
      const { error } = await supabase
        .from("notification_deliveries")
        .update({ status: "dropped", last_error: errorText.slice(0, 500), updated_at: new Date().toISOString() })
        .eq("id", deliveryId);
      if (error) throw new Error(`delivery dropped update failed: ${error.message}`);
    },

    async disableSubscription(subscriptionId) {
      const { error } = await supabase
        .from("push_subscriptions")
        .update({ disabled_at: new Date().toISOString() })
        .eq("id", subscriptionId);
      if (error) throw new Error(`subscription disable failed: ${error.message}`);
    },

    async countRegularStudentPushes(userId, since) {
      // The daily cap counts pushes that were actually queued (T2 R1-cap-count-semantics): a notice
      // recorded while the student had no device — or one that was capped anyway — has no delivery
      // row and must not eat the quota. The delivery counts are resolved in code over the embedded
      // resource so a notice counts at most once.
      const { data, error } = await supabase
        .from("notifications")
        .select("id, notification_deliveries(count)")
        .eq("user_id", userId)
        .eq("audience", "student")
        .eq("priority", "normal")
        .gte("created_at", since.toISOString());
      if (error) throw new Error(`push count failed: ${error.message}`);
      return (data ?? []).filter(
        (row) =>
          ((row.notification_deliveries as { count: number }[] | null)?.[0]?.count ?? 0) > 0,
      ).length;
    },

    async staffUserIds() {
      const { data, error } = await supabase.from("profiles").select("user_id").in("role", ["coach", "admin"]);
      if (error) throw new Error(`staff lookup failed: ${error.message}`);
      return (data ?? []).map((row) => row.user_id as string);
    },
  };
}
