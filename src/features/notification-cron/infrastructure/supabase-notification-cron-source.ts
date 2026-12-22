import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { reviewWindow } from "../application/sweep";
import type { CronSource, PainAlert, PendingTransfer, SubmittedReview } from "../application/ports";

type PaymentRow = {
  id: string;
  reference: string;
  amount_mxn: number | string;
  email: string | null;
  user_id: string | null;
  created_at: string;
};

type ProfileRow = { user_id: string; display_name: string | null };

// Display names of these users; the cron runs with the service role, which cannot read auth emails
// (user_emails is staff-only), so the profile display name stands in for the buyer label.
async function displayNames(supabase: SupabaseClient, userIds: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(userIds.filter(Boolean))];
  if (unique.length === 0) return new Map();
  const { data, error } = await supabase.from("profiles").select("user_id, display_name").in("user_id", unique);
  if (error) throw new Error(`profiles read failed: ${error.message}`, { cause: error });
  const names = new Map<string, string>();
  for (const row of (data ?? []) as ProfileRow[]) {
    const name = row.display_name?.trim();
    if (name) names.set(row.user_id, name);
  }
  return names;
}

// One pending payment row, with the buyer label the admin screens show: the guest email she paid
// with, else the display name, else "—". A missing profile row never throws.
function toPendingTransfer(row: PaymentRow, names: Map<string, string>): PendingTransfer {
  const name = row.user_id ? names.get(row.user_id) : undefined;
  return {
    id: row.id,
    reference: row.reference,
    amountMxn: Number(row.amount_mxn),
    buyer: row.email?.trim() || name || "—",
    createdAt: new Date(row.created_at),
  };
}

const PAYMENT_COLUMNS = "id, amount_mxn, email, user_id, created_at";
// membership_payments has no email column: its buyer label falls back to the display name.
const MEMBERSHIP_PAYMENT_COLUMNS = "id, amount_mxn, user_id, created_at";

// Service-role adapter: RLS does not apply here, and every read below is a fixed, reviewed
// statement — no request data reaches a query. Returns every pending transfer; the sweep decides
// which ones are old enough (application concern, unit-tested there).
export function createSupabaseNotificationCronSource(supabase: SupabaseClient): CronSource {
  return {
    async pendingTransfers(): Promise<PendingTransfer[]> {
      const payments = await supabase
        .from("payments")
        .select(`${PAYMENT_COLUMNS}, provider_session_id`)
        .eq("provider", "transfer")
        .eq("status", "pending")
        .order("created_at", { ascending: true });
      if (payments.error) throw new Error(`pending payments read failed: ${payments.error.message}`, { cause: payments.error });
      const membershipPayments = await supabase
        .from("membership_payments")
        .select(`${MEMBERSHIP_PAYMENT_COLUMNS}, provider_ref`)
        .eq("provider", "transfer")
        .eq("status", "pending")
        .order("created_at", { ascending: true });
      if (membershipPayments.error) throw new Error(`pending membership payments read failed: ${membershipPayments.error.message}`, { cause: membershipPayments.error });

      const rows: PaymentRow[] = [
        ...((payments.data ?? []) as (PaymentRow & { provider_session_id: string })[]).map((row) => ({ ...row, reference: row.provider_session_id })),
        ...((membershipPayments.data ?? []) as (Omit<PaymentRow, "email"> & { provider_ref: string })[]).map((row) => ({
          ...row,
          email: null,
          reference: row.provider_ref,
        })),
      ];
      const names = await displayNames(supabase, rows.flatMap((row) => (row.user_id ? [row.user_id] : [])));
      return rows.map((row) => toPendingTransfer(row, names));
    },

    async painAlerts(): Promise<PainAlert[]> {
      const { data, error } = await supabase
        .from("alerts")
        .select("id, user_id, payload, created_at")
        .eq("kind", "pain_reported")
        .in("status", ["open", "acknowledged"])
        .order("created_at", { ascending: true });
      if (error) throw new Error(`pain alerts read failed: ${error.message}`, { cause: error });
      const userIds = ((data ?? []) as { user_id: string }[]).map((row) => row.user_id);
      const names = await displayNames(supabase, userIds);
      return ((data ?? []) as { id: string; user_id: string; payload: Record<string, unknown>; created_at: string }[]).map((row) => ({
        id: row.id,
        student: names.get(row.user_id) ?? "—",
        zones: Array.isArray(row.payload?.pain_zones)
          ? row.payload.pain_zones.filter((zone): zone is string => typeof zone === "string")
          : [],
        createdAt: new Date(row.created_at),
      }));
    },

    async submittedReviews(): Promise<SubmittedReview[]> {
      const window = reviewWindow(new Date());
      const { data, error } = await supabase
        .from("technique_reviews")
        .select("id, user_id, exercise, due_at")
        .eq("status", "submitted")
        .gte("due_at", window.from.toISOString())
        .lt("due_at", window.until.toISOString())
        .order("due_at", { ascending: true });
      if (error) throw new Error(`technique reviews read failed: ${error.message}`, { cause: error });
      const userIds = ((data ?? []) as { user_id: string }[]).map((row) => row.user_id);
      const names = await displayNames(supabase, userIds);
      return ((data ?? []) as { id: string; user_id: string; exercise: string | null; due_at: string | null }[]).map((row) => ({
        id: row.id,
        student: names.get(row.user_id) ?? "—",
        exercise: row.exercise,
        dueAt: row.due_at ? new Date(row.due_at) : null,
      }));
    },
  };
}
