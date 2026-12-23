import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { membershipWindow, programStartWindow, reviewWindow, studentTransferCutoff } from "../application/sweep";
import type {
  CronSource,
  MembershipDeadline,
  PainAlert,
  PendingTransfer,
  ProgramStart,
  StudentPendingTransfer,
  SubmittedReview,
  WelcomeUpdate,
} from "../application/ports";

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
// The student transfer notice needs no buyer label: the notice is addressed to her user id, so no
// email column is selected (payments has one; membership-style tables would not).
const STUDENT_TRANSFER_COLUMNS = "id, user_id, provider_session_id, amount_mxn, created_at";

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

    // Active enrollments whose program starts today or tomorrow in Mexico City (T7a: S1), only in
    // programs the student can see (published, the same condition the RLS model applies). The
    // sweep decides which of the two days each row is.
    async programStarts(now: Date): Promise<ProgramStart[]> {
      const window = programStartWindow(now);
      const { data, error } = await supabase
        .from("enrollments")
        .select("id, user_id, starts_on, program:programs!inner(title)")
        .eq("status", "active")
        .eq("program.is_published", true)
        .in("starts_on", [window.today, window.tomorrow])
        .order("starts_on", { ascending: true });
      if (error) throw new Error(`program starts read failed: ${error.message}`, { cause: error });
      return ((data ?? []) as unknown as { id: string; user_id: string; starts_on: string; program: { title: string } }[]).map((row) => ({
        userId: row.user_id,
        enrollmentId: row.id,
        programTitle: row.program.title,
        startsOn: row.starts_on,
      }));
    },

    // Active enrollments in published programs whose welcome changed after she last opened it:
    // her `program_welcome_reads.seen_at` must exist and be earlier than
    // `programs.welcome_updated_at` — the same comparison the app's `welcomeStatus` applies
    // (PostgREST cannot compare two columns, so the reads are joined in code over the fixed,
    // bounded reads).
    async welcomeUpdates(): Promise<WelcomeUpdate[]> {
      const reads = await supabase.from("program_welcome_reads").select("user_id, program_id, seen_at");
      if (reads.error) throw new Error(`welcome reads read failed: ${reads.error.message}`, { cause: reads.error });
      const seenAt = new Map<string, string>();
      for (const row of (reads.data ?? []) as { user_id: string; program_id: string; seen_at: string }[]) {
        seenAt.set(`${row.user_id}:${row.program_id}`, row.seen_at);
      }
      const { data, error } = await supabase
        .from("enrollments")
        .select("user_id, program_id, program:programs!inner(title, welcome_updated_at)")
        .eq("status", "active")
        .eq("program.is_published", true)
        .order("user_id", { ascending: true });
      if (error) throw new Error(`welcome enrollments read failed: ${error.message}`, { cause: error });
      const rows: WelcomeUpdate[] = [];
      for (const row of (data ?? []) as unknown as {
        user_id: string;
        program_id: string;
        program: { title: string; welcome_updated_at: string | null };
      }[]) {
        const updatedAt = row.program.welcome_updated_at;
        const seen = seenAt.get(`${row.user_id}:${row.program_id}`);
        // Millisecond precision: enough to tell "changed after her visit" apart, same as the app.
        if (!updatedAt || !seen || Date.parse(seen) >= Date.parse(updatedAt)) continue;
        rows.push({ userId: row.user_id, programId: row.program_id, programTitle: row.program.title, welcomeUpdatedAt: updatedAt });
      }
      return rows;
    },

    // Active memberships that ended yesterday or run out within the next 7 days, Mexico City
    // (T7a: S1). `auto_renew` is kept in the row: the sweep mutes the expiring notice for a
    // self-renewing subscription, unit-tested there.
    async membershipsEnding(now: Date): Promise<MembershipDeadline[]> {
      const window = membershipWindow(now);
      const { data, error } = await supabase
        .from("memberships")
        .select("id, user_id, ends_on, auto_renew, plan:membership_plans!inner(title)")
        .eq("status", "active")
        .gte("ends_on", window.yesterday)
        .lte("ends_on", window.lastDay)
        .order("ends_on", { ascending: true });
      if (error) throw new Error(`membership deadlines read failed: ${error.message}`, { cause: error });
      return ((data ?? []) as unknown as {
        id: string;
        user_id: string;
        ends_on: string;
        auto_renew: boolean;
        plan: { title: string };
      }[]).map((row) => ({
        userId: row.user_id,
        membershipId: row.id,
        planTitle: row.plan.title,
        endsOn: row.ends_on,
        autoRenew: row.auto_renew,
      }));
    },

    // Pending transfer payments of signed-in students older than 48 h (T7a: S1). Guests are
    // excluded (`user_id` required — a claimed guest payment has one); the sweep re-checks the
    // cutoff so the rule stays unit-tested in the application.
    async pendingStudentTransfers(now: Date): Promise<StudentPendingTransfer[]> {
      const cutoff = studentTransferCutoff(now);
      const { data, error } = await supabase
        .from("payments")
        .select(STUDENT_TRANSFER_COLUMNS)
        .eq("provider", "transfer")
        .eq("status", "pending")
        .not("user_id", "is", null)
        .lt("created_at", cutoff.toISOString())
        .order("created_at", { ascending: true });
      if (error) throw new Error(`pending student transfers read failed: ${error.message}`, { cause: error });
      return ((data ?? []) as {
        id: string;
        user_id: string;
        provider_session_id: string;
        amount_mxn: number | string;
        created_at: string;
      }[]).map((row) => ({
        id: row.id,
        userId: row.user_id,
        reference: row.provider_session_id,
        amountMxn: Number(row.amount_mxn),
        createdAt: new Date(row.created_at),
      }));
    },
  };
}
