// Ports of the notifications cron sweep (odd/tasks/push-notifications.md T5: S2, S5). Application
// depends only on these; Supabase and the server-notifications glue live in infrastructure.

import type { DispatchTotals } from "@/features/notifications/application/dispatch";
import type { NoticeData } from "@/features/notifications/domain/catalog";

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

// One active enrollment whose program starts today or tomorrow in Mexico City (T7a: S1). The
// sweep decides which of the two days it is and words the notice accordingly.
export type ProgramStart = {
  userId: string;
  enrollmentId: string;
  programTitle: string;
  // YYYY-MM-DD, Mexico City.
  startsOn: string;
};

// One active enrollment whose program's welcome changed after she last opened it (`seen_at`
// earlier than `welcome_updated_at`, the same rule the app's `welcomeStatus` applies). The
// timestamp is kept raw because it is part of the dedup key: a new edit means a new notice.
export type WelcomeUpdate = {
  userId: string;
  programId: string;
  programTitle: string;
  // Raw Postgres timestamp of `programs.welcome_updated_at`.
  welcomeUpdatedAt: string;
};

// One active membership that ended yesterday or runs out within the next 7 days. The sweep decides
// expiring or ended from the day (application concern, unit-tested there), like the pending
// transfers above; `autoRenew` only mutes the expiring notice (a subscription renews itself).
export type MembershipDeadline = {
  userId: string;
  membershipId: string;
  planTitle: string;
  // YYYY-MM-DD, Mexico City.
  endsOn: string;
  autoRenew: boolean;
};

// One transfer payment of a signed-in student still pending after the notice window; the sweep
// decides which ones are old enough (application concern, unit-tested there).
export type StudentPendingTransfer = {
  id: string;
  userId: string;
  reference: string;
  amountMxn: number;
  createdAt: Date;
};

// One active enrollment whose current week the sweep already evaluated (T7b: S1). `weekDone`
// follows the same rule the check-in and the next-week button apply (every routine day of the
// week has a completed session, counted across every version of the block); `next` says there is
// a next week and staff already published it; `checkinDone` whether she answered this week's
// check-in. The sweep decides the branch (application concern, unit-tested there).
export type WeekDoneCandidate = {
  userId: string;
  enrollmentId: string;
  blockPosition: number;
  week: number;
  weekDone: boolean;
  next: boolean;
  checkinDone: boolean;
};

// One enrollment whose current week was just published (T7b2: S1): the week row her current
// position points at was stamped `weeks.published_at` inside the window. The stamp travels so the
// sweep re-checks the 24 h bound (application concern, unit-tested there), and `readable` is the
// gate (`program_week_published` over her position) so she is never told to train a week staff
// have closed again after stamping it.
export type WeekPublishedCandidate = {
  userId: string;
  enrollmentId: string;
  // The `weeks` row her current position points at: it carries the dedup key.
  weekId: string;
  week: number;
  // The trigger's stamp (`weeks.published_at`).
  publishedAt: Date;
  readable: boolean;
};

// One enrollment of a program sold by progress whose row already carries `finished_on`, with what
// the sweep still needs to decide the notice: whether she holds another active enrollment of the
// same program and which block her next purchase would start at (`next_block_for`, null when none
// is left). The sweep applies the day cutoff and the branch (unit-tested there).
export type FinishedBlock = {
  userId: string;
  enrollmentId: string;
  programTitle: string;
  // YYYY-MM-DD, Mexico City.
  finishedOn: string;
  otherActiveEnrollment: boolean;
  nextBlock: number | null;
};

// One paid technique review still `awaiting_upload` (T7c: S1). `paidAt` is the column the payment
// webhook stamps when the checkout is recorded (`record_technique_review_payment`, not null from
// then on): the sweep decides the 48 h bound from it (application concern, unit-tested there).
export type AwaitingUploadReview = {
  id: string;
  userId: string;
  exercise: string | null;
  paidAt: Date;
};

// One technique review Laura answered (T7c: S1). The answer already goes out by email; this push
// complements it. The sweep decides the 7-day window from `answeredAt` so answers from before the
// rule never fire in a burst (application concern, unit-tested there).
export type AnsweredReview = {
  id: string;
  userId: string;
  exercise: string | null;
  answeredAt: Date;
};

// One broadcast the staff scheduled and that is due now (T9a: S3). The audience travels raw (the
// jsonb the staff picked) because resolving it is the database's job (`broadcast_recipients`);
// `createdBy` is who wrote it, recorded on every inbox row it produces.
export type DueBroadcast = {
  id: string;
  title: string;
  body: string;
  url: string;
  audience: Record<string, unknown>;
  createdBy: string | null;
};

// What the sweep reads, already resolved to the labels the notices show.
export type CronSource = {
  pendingTransfers(): Promise<PendingTransfer[]>;
  painAlerts(): Promise<PainAlert[]>;
  submittedReviews(): Promise<SubmittedReview[]>;
  programStarts(now: Date): Promise<ProgramStart[]>;
  welcomeUpdates(): Promise<WelcomeUpdate[]>;
  membershipsEnding(now: Date): Promise<MembershipDeadline[]>;
  pendingStudentTransfers(now: Date): Promise<StudentPendingTransfer[]>;
  weekDoneCandidates(now: Date): Promise<WeekDoneCandidate[]>;
  weekPublishedCandidates(now: Date): Promise<WeekPublishedCandidate[]>;
  finishedBlocks(now: Date): Promise<FinishedBlock[]>;
  awaitingUploadReviews(now: Date): Promise<AwaitingUploadReview[]>;
  answeredReviews(now: Date): Promise<AnsweredReview[]>;
  // Due scheduled broadcasts, bounded to the batch (T9a: S3).
  scheduledBroadcasts(now: Date): Promise<DueBroadcast[]>;
  // The user ids of the audience jsonb, resolved by `broadcast_recipients` in the database.
  broadcastAudience(audience: DueBroadcast["audience"]): Promise<string[]>;
  // The users that already received any broadcast message since `since` (the start of the Mexico
  // City day): the one-broadcast-per-student-per-day rule.
  broadcastedTodaySince(since: Date): Promise<string[]>;
  // Marks the broadcast sent with how many students the run reached. After this the sweep never
  // sees the row again; if it fails, the row stays scheduled and the next minute retries it with
  // the dedup keys keeping the already-notified students out.
  markBroadcastSent(id: string, recipientsCount: number): Promise<void>;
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

// One student notice to record and push, addressed to her user id. The kinds here are the calendar,
// membership and review rules the cron sweep creates (T7a, T7b, T7c: S1); the payment path creates
// its own outside the cron. `dedupKey` is unique per fact, so a sweep that runs every minute never
// records the same notice twice.
export type StudentNotice =
  | {
      kind: "student.program_start";
      data: NoticeData["student.program_start"];
      userId: string;
      dedupKey: string;
    }
  | { kind: "student.welcome_new"; data: NoticeData["student.welcome_new"]; userId: string; dedupKey: string }
  | {
      kind: "student.membership_expiring";
      data: NoticeData["student.membership_expiring"];
      userId: string;
      dedupKey: string;
    }
  | {
      kind: "student.membership_ended";
      data: NoticeData["student.membership_ended"];
      userId: string;
      dedupKey: string;
    }
  | {
      kind: "student.transfer_pending";
      data: NoticeData["student.transfer_pending"];
      userId: string;
      dedupKey: string;
    }
  | {
      kind: "student.week_done";
      data: NoticeData["student.week_done"];
      userId: string;
      dedupKey: string;
    }
  | {
      kind: "student.week_published";
      data: NoticeData["student.week_published"];
      userId: string;
      dedupKey: string;
    }
  | {
      kind: "student.block_finished";
      data: NoticeData["student.block_finished"];
      userId: string;
      dedupKey: string;
    }
  | {
      kind: "student.review_upload_reminder";
      data: NoticeData["student.review_upload_reminder"];
      userId: string;
      dedupKey: string;
    }
  | {
      kind: "student.review_answered";
      data: NoticeData["student.review_answered"];
      userId: string;
      dedupKey: string;
    }
  | {
      // The dashboard informational message (T9a: S3). The only cron notice that carries
      // `createdBy`: the inbox row records who sent it, like the staff-created rows elsewhere.
      kind: "student.message";
      data: NoticeData["student.message"];
      userId: string;
      createdBy?: string | null;
      dedupKey: string;
    };

export type StudentNoticeSender = {
  send(notice: StudentNotice): Promise<void>;
};

// The delivery sweep (`dispatchPending`): retries, morning queue and anything a crashed request
// left. Null when the VAPID keys are missing: nothing is claimed as delivered then.
export type PushDispatcher = {
  dispatch(limit?: number): Promise<DispatchTotals | null>;
};
