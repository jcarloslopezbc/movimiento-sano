// Ports of the notifications cron sweep (odd/tasks/push-notifications.md T5: S2, S5). Application
// depends only on these; Supabase and the server-notifications glue live in infrastructure.

import type { DispatchTotals } from "@/features/notifications/application/dispatch";

// One pending transfer payment (program or membership) waiting for staff validation.
// `buyer` is the label the admin screens show the coach: the guest email, else the profile display
// name, else "—" (the cron cannot read auth emails, so the display name stands in for it).
export type PendingTransfer = {
  id: string;
  // `MS-XXXXXXXX` for transfers (`provider_session_id` / `provider_ref`).
  reference: string;
  amountMxn: number;
  buyer: string;
  createdAt: Date;
};

// One open or acknowledged pain alert (`alerts`, kind pain_reported). Zones come from the check-in
// payload; they are staff-only content and never reach a student push.
export type PainAlert = {
  id: string;
  student: string;
  zones: string[];
  createdAt: Date;
};

// One technique review still waiting for the staff answer (`submitted`).
export type SubmittedReview = {
  id: string;
  student: string;
  exercise: string | null;
  dueAt: Date | null;
};

// What the sweep reads, already resolved to the labels the notices show.
export type CronSource = {
  pendingTransfers(): Promise<PendingTransfer[]>;
  painAlerts(): Promise<PainAlert[]>;
  submittedReviews(): Promise<SubmittedReview[]>;
};

// One staff notice to record and push. `dedupKey` is unique per fact, so a sweep that runs every
// minute never records the same notice twice (the store upserts with ON CONFLICT DO NOTHING).
export type StaffNotice =
  | {
      kind: "staff.transfer_reminder";
      data: { reference: string; amount: string; email: string; days: number };
      dedupKey: string;
    }
  | { kind: "staff.pain_reported"; data: { student: string; zones: string }; dedupKey: string }
  | { kind: "staff.review_due"; data: { student: string; exercise: string }; dedupKey: string };

export type StaffNoticeSender = {
  send(notice: StaffNotice): Promise<void>;
};

// The delivery sweep (`dispatchPending`): retries, morning queue and anything a crashed request
// left. Null when the VAPID keys are missing: nothing is claimed as delivered then.
export type PushDispatcher = {
  dispatch(limit?: number): Promise<DispatchTotals | null>;
};
