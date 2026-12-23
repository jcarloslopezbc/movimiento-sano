"use server";

import { revalidatePath } from "next/cache";

import { createServerSupabase } from "@/shared/infrastructure/supabase/server";
import { readOwnRole } from "@/features/profiles/infrastructure/supabase-profile-reader";

import { testNoticeKind } from "../domain/catalog";
import { sendNotification } from "../infrastructure/server-notifications";
import { reportRpcFailure } from "./rpc-failure";

// What her phone does with notices: register this device, ask for a test notice, and mark the
// inbox read. Every write goes through the RPCs the migration provides, which own the invariants
// (push-notifications T1): no direct table writes.

export type RegistrationResult = { status: "registered" } | { status: "unavailable" };

export type SubscriptionRegistrationInput = { endpoint: string; p256dh: string; auth: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The endpoint and both keys come from the browser's PushSubscription; the RPC revalidates them
// and keeps at most five devices per account.
export async function registerPushSubscriptionAction(
  subscription: SubscriptionRegistrationInput,
  userAgent: string,
): Promise<RegistrationResult> {
  try {
    const supabase = await createServerSupabase();
    const { error } = await supabase.rpc("register_push_subscription", {
      p_endpoint: subscription.endpoint,
      p_p256dh: subscription.p256dh,
      p_auth: subscription.auth,
      p_user_agent: userAgent.slice(0, 300),
    });
    return error ? { status: "unavailable" } : { status: "registered" };
  } catch {
    return { status: "unavailable" };
  }
}

// S5: a test notice per device, so she can check her phone really rings. A fresh dedup key every
// time: sending the test twice is her choice, not a repeated fact. The kind follows the caller's
// role (S2): the panel's staff gets the staff test, anyone else the student one.
export async function sendTestNoticeAction(): Promise<{ status: "sent" | "unavailable" }> {
  try {
    const supabase = await createServerSupabase();
    const { data } = await supabase.auth.getClaims();
    const userId = typeof data?.claims.sub === "string" ? data.claims.sub : "";
    if (!userId) return { status: "unavailable" };
    // Same normalized role read the staff check uses: a read failure fails closed (unavailable)
    // instead of sending a staff member the student test.
    const role = await readOwnRole(supabase, userId);
    const kind = testNoticeKind(role);
    await sendNotification({
      kind,
      data: {},
      recipients: [userId],
      dedupKey: `device-test-${crypto.randomUUID()}`,
    });
    return { status: "sent" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function markNotificationReadAction(id: string): Promise<void> {
  if (!UUID.test(id)) return;
  const supabase = await createServerSupabase();
  // Supabase answers failures in `{ error }`, not as rejected promises (push-notifications T11,
  // T3 R3-003/R3-006): check the field explicitly and log it — the UI must not crash and the
  // refresh still shows the stored state of the next render.
  const { error } = await supabase.rpc("mark_notification_read", { p_id: id });
  if (error) reportRpcFailure("No pudimos marcar el aviso como leído", error);
  revalidatePath("/app/avisos");
  revalidatePath("/admin/avisos");
}

export async function markAllNotificationsReadAction(): Promise<void> {
  const supabase = await createServerSupabase();
  // Same `{ error }` contract: log it, never throw into the UI (push-notifications T11).
  const { error } = await supabase.rpc("mark_all_notifications_read");
  if (error) reportRpcFailure("No pudimos marcar los avisos como leídos", error);
  revalidatePath("/app/avisos");
  revalidatePath("/admin/avisos");
}
