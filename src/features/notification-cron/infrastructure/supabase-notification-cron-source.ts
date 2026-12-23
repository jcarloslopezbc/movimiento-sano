import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { membershipWindow, blockFinishedWindow, cdmxDateKey, programStartWindow, reviewAnsweredSince, reviewUploadCutoff, reviewWindow, studentTransferCutoff, FINISHED_BLOCKS_BATCH, WEEK_DONE_BATCH, BROADCASTS_BATCH, weekPublishedCutoff } from "../application/sweep";
import { pickRoutinePerEnvironment } from "@/features/program/domain/routine";
import { nextPosition, type Position } from "@/features/workout-session/domain/today";
import type {
  CronSource,
  AnsweredReview,
  AwaitingUploadReview,
  DueBroadcast,
  FinishedBlock,
  MembershipDeadline,
  PainAlert,
  PendingTransfer,
  ProgramStart,
  StudentPendingTransfer,
  SubmittedReview,
  WeekDoneCandidate,
  WeekPublishedCandidate,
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

// One active enrollment of the week-done batch: her block range in the program (null range: the
// whole program), what she chose last, and the program's shape.
type EnrollmentRow = {
  id: string;
  user_id: string;
  program_id: string;
  block_from: number | null;
  block_to: number | null;
  selected_at: string | null;
  starts_on: string;
  finished_on: string | null;
  program: { title: string; weeks_per_block: number; access_mode: string };
};

type BlockRow = { id: string; program_id: string; position: number; title: string };
type WeekRow = { block_id: string; position: number; is_published: boolean };
type BlockTemplateRow = {
  block_id: string;
  week_offset: number;
  template: { id: string; environment: string; level: string | null; is_published: boolean };
};
type DayRow = { workout_template_id: string; day_index: number; week_from: number; week_to: number };
type PublishedWeekRow = { id: string; block_id: string; position: number; is_published: boolean; published_at: string | null };
// One student's current week, resolved: the enrollment row the ranking picked, her position, the
// block row of that position, and where the next week would be (only the week-done section needs
// the last two).
type Prepared = { row: EnrollmentRow; position: Position; block: BlockRow | null; to: Position | null; nextBlock: BlockRow | null };
type SessionRow = { enrollment_id: string; block_position: number; week: number; day_index: number };
type CheckInRow = { enrollment_id: string; block_position: number; week: number };
type RelatedEnrollmentRow = {
  id: string;
  user_id: string;
  program_id: string;
  status: string;
  block_from: number | null;
  block_to: number | null;
};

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

// The week-done batch (T7b: S1) mirrors the app's reads with the service role: the batch is the
// `active_enrollments` rule (published program, active, started, not ended), ordered by student.
const WEEK_DONE_ENROLLMENT_COLUMNS =
  "id, user_id, program_id, block_from, block_to, selected_at, starts_on, finished_on, program:programs!inner(title, weeks_per_block, access_mode)";
// The block-finished candidates: a program sold by progress whose enrollment row already carries
// `finished_on` at or before yesterday (Mexico City, the bound the sweep re-checks).
const FINISHED_BLOCK_COLUMNS =
  "id, user_id, program_id, block_from, block_to, finished_on, program:programs!inner(title, access_mode)";

// Mirrors `program_position(target, program)` over the batch's rows of one student and program
// (the same candidate ranks: her stored position inside a block she is in, the first block of a
// newer purchase, the last block of an older one, else the last block of a finished enrollment,
// where Today shows it read-only). `blockCount` is the program's real block count.
function positionOf(
  rows: EnrollmentRow[],
  stored: { block: number; week: number } | null,
  weeksPerBlock: number,
  blockCount: number,
): { row: EnrollmentRow; position: Position } | null {
  const block = stored?.block ?? 0;
  const week = stored?.week ?? 1;
  const range = (row: EnrollmentRow) => {
    const first = row.block_from ?? 1;
    return { first, last: Math.max(Math.min(row.block_to ?? blockCount, blockCount), first) };
  };
  // `selected_at desc nulls last, starts_on desc`, the RPC's recency order inside a rank.
  const byRecency = (a: EnrollmentRow, b: EnrollmentRow) => {
    const starts = Date.parse(b.starts_on) - Date.parse(a.starts_on);
    if (a.selected_at === null || b.selected_at === null) {
      if (a.selected_at === b.selected_at) return starts;
      return a.selected_at === null ? 1 : -1;
    }
    const selected = Date.parse(b.selected_at) - Date.parse(a.selected_at);
    return selected !== 0 ? selected : starts;
  };
  const pick = (list: EnrollmentRow[]) => [...list].sort(byRecency)[0];
  const open = rows.filter((row) => row.finished_on == null);
  const inside = pick(open.filter((row) => range(row).first <= block && block <= range(row).last));
  if (inside) return { row: inside, position: { blockPosition: block, weekInBlock: week } };
  const newer = pick(open.filter((row) => range(row).first > block));
  if (newer) return { row: newer, position: { blockPosition: range(newer).first, weekInBlock: 1 } };
  const older = [...open].filter((row) => range(row).last < block).sort((a, b) => range(b).last - range(a).last || byRecency(a, b))[0];
  if (older) return { row: older, position: { blockPosition: range(older).last, weekInBlock: weeksPerBlock } };
  const closed = [...rows.filter((row) => row.finished_on != null)].sort((a, b) => range(b).last - range(a).last || byRecency(a, b))[0];
  if (closed) return { row: closed, position: { blockPosition: range(closed).last, weekInBlock: weeksPerBlock } };
  return null;
}

// Mirrors `program_outline`'s `purchased` over the batch's rows of one student and program: a
// block is bought when an active enrollment's range covers it.
function purchasedBlocksOf(rows: EnrollmentRow[], blockCount: number): number[] {
  const blocks: number[] = [];
  for (let position = 1; position <= blockCount; position++) {
    if (rows.some((row) => (row.block_from ?? 1) <= position && position <= (row.block_to ?? blockCount))) blocks.push(position);
  }
  return blocks;
}

// Mirrors `program_week_published(program, block, week)` over the weeks rows: a week is published
// unless its row for that block and position says it is not (a week with no row is open).
function weekPublishedOf(rows: WeekRow[], blockId: string, week: number): boolean {
  return !rows.some((row) => row.block_id === blockId && row.position === week && row.is_published === false);
}

// The block her next purchase of a program would start at (`next_block_for`): null when the whole
// program or its last block is already bought. `bought` keeps the same statuses the function does.
function nextBlockOf(bought: RelatedEnrollmentRow[], blockCount: number): number | null {
  if (bought.some((row) => row.block_from == null)) return null;
  const last = Math.max(0, ...bought.map((row) => row.block_to ?? 0));
  return last >= blockCount ? null : last + 1;
}

// The first half of the week sections (T7b, T7b2: S1), shared: the active-enrollment batch (the
// same bound for both, oldest students first, bounded), her stored `program_positions` row ranked
// the way `program_position` ranks purchases (`positionOf`), and the block row of that position.
// One round trip per table, never per student; [] when the batch is empty.
async function currentWeekPositions(supabase: SupabaseClient, today: string): Promise<Prepared[]> {
  const batch = await supabase
    .from("enrollments")
    .select(WEEK_DONE_ENROLLMENT_COLUMNS)
    .eq("status", "active")
    .eq("program.is_published", true)
    .lte("starts_on", today)
    .or(`ends_on.is.null,ends_on.gte.${today}`)
    .order("user_id", { ascending: true })
    .limit(WEEK_DONE_BATCH);
  if (batch.error) throw new Error(`week enrollments read failed: ${batch.error.message}`, { cause: batch.error });
  const rows = (batch.data ?? []) as unknown as EnrollmentRow[];
  if (rows.length === 0) return [];

  const userIds = [...new Set(rows.map((row) => row.user_id))];
  const programIds = [...new Set(rows.map((row) => row.program_id))];

  const [storedRead, blocksRead] = await Promise.all([
    supabase.from("program_positions").select("user_id, program_id, block_position, week").in("user_id", userIds),
    supabase.from("blocks").select("id, program_id, position, title").in("program_id", programIds),
  ]);
  if (storedRead.error) throw new Error(`program positions read failed: ${storedRead.error.message}`, { cause: storedRead.error });
  if (blocksRead.error) throw new Error(`blocks read failed: ${blocksRead.error.message}`, { cause: blocksRead.error });

  const stored = new Map<string, { block: number; week: number }>();
  for (const row of (storedRead.data ?? []) as { user_id: string; program_id: string; block_position: number; week: number }[]) {
    stored.set(`${row.user_id}|${row.program_id}`, { block: row.block_position, week: row.week });
  }
  const blocks = new Map<string, BlockRow[]>();
  for (const row of (blocksRead.data ?? []) as BlockRow[]) {
    const list = blocks.get(row.program_id) ?? [];
    list.push(row);
    blocks.set(row.program_id, list);
  }
  const blockCountOf = (programId: string) => Math.max(0, ...(blocks.get(programId) ?? []).map((row) => row.position));

  const groups = new Map<string, EnrollmentRow[]>();
  for (const row of rows) {
    const key = `${row.user_id}|${row.program_id}`;
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }
  const prepared: Prepared[] = [];
  for (const [key, group] of groups) {
    const programId = key.split("|")[1]!;
    const program = group[0]!.program;
    const blockCount = blockCountOf(programId);
    const found = positionOf(group, stored.get(key) ?? null, program.weeks_per_block, blockCount);
    if (!found) continue;
    const programBlocks = blocks.get(programId) ?? [];
    const block = programBlocks.find((row) => row.position === found.position.blockPosition) ?? null;
    const to = nextPosition(found.position, purchasedBlocksOf(group, blockCount), program.weeks_per_block);
    // The next week usually stays in her block: only a step into another block needs its row.
    const nextBlock = to ? (to.blockPosition === found.position.blockPosition ? block : (programBlocks.find((row) => row.position === to.blockPosition) ?? null)) : null;
    prepared.push({ row: found.row, position: found.position, block, to, nextBlock });
  }
  return prepared;
}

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

    // Her current week and what it asks of her (T7b: S1), evaluated for a bounded batch of active
    // enrollments (oldest students first). Every read below is batched: one round trip per table,
    // never per student — the cron runs with the service role and cannot use the session
    // repositories, so the app's rules are mirrored here over the same tables (see the helpers
    // above): her stored position (`program_positions`), her level and environment
    // (`onboarding_answers`), the block's routine versions for her level (published only, one per
    // environment, her level's routine over the one for every level), the days of the routine week
    // (`week_offset + week` inside `week_from..week_to`), the completed sessions and the week's
    // check-in. A week staff have not published is skipped (`program_week_published`'s rule over
    // `weeks.is_published`). The sweep decides the branch; the candidate stays total.
    async weekDoneCandidates(now: Date): Promise<WeekDoneCandidate[]> {
      const prepared = await currentWeekPositions(supabase, cdmxDateKey(now));
      if (prepared.length === 0) return [];

      const userIds = [...new Set(prepared.map((item) => item.row.user_id))];
      const answersRead = await supabase.from("onboarding_answers").select("user_id, environment, level").in("user_id", userIds);
      if (answersRead.error) throw new Error(`onboarding answers read failed: ${answersRead.error.message}`, { cause: answersRead.error });
      const profiles = new Map<string, { environment: string; level: string | null }>();
      for (const row of (answersRead.data ?? []) as { user_id: string; environment: string; level: string | null }[]) {
        profiles.set(row.user_id, { environment: row.environment, level: row.level });
      }

      const weekBlockIds = [...new Set(prepared.flatMap((item) => [item.block?.id, item.nextBlock?.id]).filter((id): id is string => id != null))];
      const weekPositions = [
        ...new Set(prepared.flatMap((item) => [item.position.weekInBlock, item.to?.weekInBlock]).filter((week): week is number => week != null)),
      ];
      const templateBlockIds = [...new Set(prepared.flatMap((item) => (item.block ? [item.block.id] : [])))];
      const enrollmentIds = prepared.map((item) => item.row.id);
      const [weeksRead, templatesRead, sessionsRead, checkInsRead] = await Promise.all([
        weekBlockIds.length === 0
          ? { data: [], error: null }
          : supabase.from("weeks").select("block_id, position, is_published").in("block_id", weekBlockIds).in("position", weekPositions),
        templateBlockIds.length === 0
          ? { data: [], error: null }
          : supabase.from("block_templates").select("block_id, week_offset, template:workout_templates!inner(id, environment, level, is_published)").in("block_id", templateBlockIds),
        supabase.from("workout_sessions").select("enrollment_id, block_position, week, day_index").in("enrollment_id", enrollmentIds).not("completed_at", "is", null),
        supabase.from("check_ins").select("enrollment_id, block_position, week").in("enrollment_id", enrollmentIds).eq("scope", "week"),
      ]);
      if (weeksRead.error) throw new Error(`weeks read failed: ${weeksRead.error.message}`, { cause: weeksRead.error });
      if (templatesRead.error) throw new Error(`routine versions read failed: ${templatesRead.error.message}`, { cause: templatesRead.error });
      if (sessionsRead.error) throw new Error(`completed sessions read failed: ${sessionsRead.error.message}`, { cause: sessionsRead.error });
      if (checkInsRead.error) throw new Error(`check-ins read failed: ${checkInsRead.error.message}`, { cause: checkInsRead.error });

      const templateIds = [...new Set(((templatesRead.data ?? []) as { template: { id: string } }[]).map((row) => row.template.id))];
      const daysRead =
        templateIds.length === 0
          ? { data: [], error: null }
          : await supabase.from("workout_days").select("workout_template_id, day_index, week_from, week_to").in("workout_template_id", templateIds);
      if (daysRead.error) throw new Error(`workout days read failed: ${daysRead.error.message}`, { cause: daysRead.error });

      const weeks = (weeksRead.data ?? []) as WeekRow[];
      const templates = ((templatesRead.data ?? []) as unknown as BlockTemplateRow[]).filter((row) => row.template != null);
      const days = (daysRead.data ?? []) as DayRow[];
      const sessions = (sessionsRead.data ?? []) as SessionRow[];
      const checkIns = (checkInsRead.data ?? []) as CheckInRow[];

      // The routines of the block she can read: her level's versions and the ones for every level,
      // published only (the student client sees no unpublished version), one per environment.
      const routinesFor = (blockId: string, level: string | null) =>
        pickRoutinePerEnvironment(
          templates
            .filter((row) => row.block_id === blockId && row.template.is_published && (row.template.level === null || row.template.level === level))
            .map((row) => ({ environment: row.template.environment, level: row.template.level, templateId: row.template.id, weekOffset: row.week_offset })),
        );

      return prepared.map(({ row, position, block, to, nextBlock }) => {
        const profile = profiles.get(row.user_id) ?? null;
        const routines = profile && block ? routinesFor(block.id, profile.level) : [];
        const dayIndexes = new Set<number>();
        for (const routine of routines) {
          const routineWeek = routine.weekOffset + position.weekInBlock;
          for (const day of days) {
            if (day.workout_template_id === routine.templateId && day.week_from <= routineWeek && routineWeek <= day.week_to) dayIndexes.add(day.day_index);
          }
        }
        const completed = new Set(
          sessions
            .filter((row_) => row_.enrollment_id === row.id && row_.block_position === position.blockPosition && row_.week === position.weekInBlock)
            .map((row_) => row_.day_index),
        );
        const weekDone = dayIndexes.size > 0 && [...dayIndexes].every((dayIndex) => completed.has(dayIndex));
        const checkinDone = checkIns.some(
          (row_) => row_.enrollment_id === row.id && row_.block_position === position.blockPosition && row_.week === position.weekInBlock,
        );
        const next = to !== null && nextBlock !== null && weekPublishedOf(weeks, nextBlock.id, to.weekInBlock);
        return {
          userId: row.user_id,
          enrollmentId: row.id,
          blockPosition: position.blockPosition,
          week: position.weekInBlock,
          weekDone,
          next,
          checkinDone,
        };
      });
    },

    // Her current week just became published (T7b2: S1): the same active-enrollment batch and
    // position ranking the week-done section uses, and the weeks rows of those positions that were
    // stamped `published_at` inside the 24 h window — the bound lives in the read, and the sweep
    // re-checks it from the stamp. The gate is read in batch instead of one `program_week_published`
    // rpc per candidate: the function answers false exactly when a weeks row for that block
    // position says it is not published, and the candidate's row is that row, so its
    // `is_published` is the same rule without a round trip per student (a week staff closed again
    // after stamping it stays in the read with `readable` false, and the sweep skips it).
    async weekPublishedCandidates(now: Date): Promise<WeekPublishedCandidate[]> {
      const cutoff = weekPublishedCutoff(now);
      const prepared = await currentWeekPositions(supabase, cdmxDateKey(now));
      if (prepared.length === 0) return [];

      const weekBlockIds = [...new Set(prepared.flatMap((item) => (item.block ? [item.block.id] : [])))];
      const weekPositions = [...new Set(prepared.map((item) => item.position.weekInBlock))];
      const weeksRead =
        weekBlockIds.length === 0
          ? { data: [], error: null }
          : await supabase
              .from("weeks")
              .select("id, block_id, position, is_published, published_at")
              .in("block_id", weekBlockIds)
              .in("position", weekPositions)
              .gte("published_at", cutoff.toISOString());
      if (weeksRead.error) throw new Error(`week published read failed: ${weeksRead.error.message}`, { cause: weeksRead.error });

      const stamps = new Map<string, PublishedWeekRow>();
      for (const row of (weeksRead.data ?? []) as PublishedWeekRow[]) {
        stamps.set(`${row.block_id}|${row.position}`, row);
      }
      return prepared.flatMap(({ row, position, block }) => {
        const stamp = block ? stamps.get(`${block.id}|${position.weekInBlock}`) : undefined;
        if (!stamp || stamp.published_at === null) return [];
        return [
          {
            userId: row.user_id,
            enrollmentId: row.id,
            weekId: stamp.id,
            week: position.weekInBlock,
            publishedAt: new Date(stamp.published_at),
            readable: stamp.is_published,
          },
        ];
      });
    },

    // The finished enrollments of programs sold by progress (T7b: S1), at or before yesterday in
    // Mexico City, with the facts the sweep needs: whether she keeps another active enrollment of
    // that program and which block her next purchase would start at (`next_block_for` over her
    // active/paused/expired enrollments of the program). The sweep applies the branch.
    async finishedBlocks(now: Date): Promise<FinishedBlock[]> {
      const { cutoff } = blockFinishedWindow(now);
      const batch = await supabase
        .from("enrollments")
        .select(FINISHED_BLOCK_COLUMNS)
        .eq("status", "active")
        .not("finished_on", "is", null)
        .lte("finished_on", cutoff)
        .eq("program.access_mode", "progress")
        .eq("program.is_published", true)
        .order("finished_on", { ascending: true })
        .limit(FINISHED_BLOCKS_BATCH);
      if (batch.error) throw new Error(`finished blocks read failed: ${batch.error.message}`, { cause: batch.error });
      const rows = (batch.data ?? []) as unknown as (EnrollmentRow & { program: { title: string; access_mode: string } })[];
      if (rows.length === 0) return [];

      const userIds = [...new Set(rows.map((row) => row.user_id))];
      const programIds = [...new Set(rows.map((row) => row.program_id))];
      const [relatedRead, blocksRead] = await Promise.all([
        supabase.from("enrollments").select("id, user_id, program_id, status, block_from, block_to").in("user_id", userIds),
        supabase.from("blocks").select("program_id, position").in("program_id", programIds),
      ]);
      if (relatedRead.error) throw new Error(`related enrollments read failed: ${relatedRead.error.message}`, { cause: relatedRead.error });
      if (blocksRead.error) throw new Error(`blocks read failed: ${blocksRead.error.message}`, { cause: blocksRead.error });
      const related = (relatedRead.data ?? []) as RelatedEnrollmentRow[];
      const blockCounts = new Map<string, number>();
      for (const row of (blocksRead.data ?? []) as { program_id: string; position: number }[]) {
        blockCounts.set(row.program_id, Math.max(blockCounts.get(row.program_id) ?? 0, row.position));
      }

      return rows.map((row) => {
        const sameProgram = related.filter((other) => other.user_id === row.user_id && other.program_id === row.program_id);
        const bought = sameProgram.filter((other) => ["active", "paused", "expired"].includes(other.status));
        return {
          userId: row.user_id,
          enrollmentId: row.id,
          programTitle: row.program.title,
          finishedOn: row.finished_on as string,
          otherActiveEnrollment: sameProgram.some((other) => other.id !== row.id && other.status === "active"),
          nextBlock: nextBlockOf(bought, blockCounts.get(row.program_id) ?? 0),
        };
      });
    },

    // Paid reviews still waiting for her video (T7c: S1): 48 h after `paid_at`, the column the
    // payment webhook stamps when the checkout is recorded. `user_id` is not null in the schema
    // and the filter stays explicit so the rule is visible here. No note, answer or video columns:
    // the notice needs the exercise only.
    async awaitingUploadReviews(now: Date): Promise<AwaitingUploadReview[]> {
      const cutoff = reviewUploadCutoff(now);
      const { data, error } = await supabase
        .from("technique_reviews")
        .select("id, user_id, exercise, paid_at")
        .eq("status", "awaiting_upload")
        .not("user_id", "is", null)
        .lt("paid_at", cutoff.toISOString())
        .order("paid_at", { ascending: true });
      if (error) throw new Error(`awaiting upload reviews read failed: ${error.message}`, { cause: error });
      return ((data ?? []) as { id: string; user_id: string; exercise: string | null; paid_at: string }[]).map((row) => ({
        id: row.id,
        userId: row.user_id,
        exercise: row.exercise,
        paidAt: new Date(row.paid_at),
      }));
    },

    // Reviews Laura answered within the last 7 days (T7c: S1): a lower bound only, so answers from
    // before the rule never fire in a burst, and no answer text is selected — the notice needs the
    // exercise only (the answer stays behind the panel and the email).
    async answeredReviews(now: Date): Promise<AnsweredReview[]> {
      const since = reviewAnsweredSince(now);
      const { data, error } = await supabase
        .from("technique_reviews")
        .select("id, user_id, exercise, answered_at")
        .eq("status", "answered")
        .not("user_id", "is", null)
        .gte("answered_at", since.toISOString())
        .order("answered_at", { ascending: true });
      if (error) throw new Error(`answered reviews read failed: ${error.message}`, { cause: error });
      return ((data ?? []) as { id: string; user_id: string; exercise: string | null; answered_at: string }[]).map((row) => ({
        id: row.id,
        userId: row.user_id,
        exercise: row.exercise,
        answeredAt: new Date(row.answered_at),
      }));
    },

    // The scheduled broadcasts that are due now (T9a: S3), oldest first, bounded to the batch: the
    // sweep never sees sent or cancelled rows (the partial index's own gate is repeated in the
    // filter so the read cannot drift) and a row scheduled for the future waits here too.
    async scheduledBroadcasts(now: Date): Promise<DueBroadcast[]> {
      const { data, error } = await supabase
        .from("notification_broadcasts")
        .select("id, title, body, url, audience, created_by")
        .eq("status", "scheduled")
        .lte("scheduled_at", now.toISOString())
        .order("scheduled_at", { ascending: true })
        .limit(BROADCASTS_BATCH);
      if (error) throw new Error(`scheduled broadcasts read failed: ${error.message}`, { cause: error });
      return ((data ?? []) as {
        id: string;
        title: string;
        body: string;
        url: string;
        audience: unknown;
        created_by: string | null;
      }[]).map((row) => ({
        id: row.id,
        title: row.title,
        body: row.body,
        url: row.url,
        audience: row.audience as DueBroadcast["audience"],
        createdBy: row.created_by ?? null,
      }));
    },

    // The audience the staff picked, resolved inside the database by `broadcast_recipients`
    // (staff-or-service gate; the cron calls it with the service role, which carries no JWT).
    async broadcastAudience(audience: DueBroadcast["audience"]): Promise<string[]> {
      const { data, error } = await supabase.rpc("broadcast_recipients", { p_audience: audience });
      if (error) throw new Error(`broadcast audience read failed: ${error.message}`, { cause: error });
      return ((data ?? []) as { user_id: string }[]).map((row) => row.user_id);
    },

    // The users that already received a broadcast message since `since` (the start of the Mexico
    // City day, the same window the store's daily-cap counts use): the one-broadcast-per-student-
    // per-day rule. Distinct user ids; kind is the whole filter because only broadcasts share it.
    async broadcastedTodaySince(since: Date): Promise<string[]> {
      const { data, error } = await supabase
        .from("notifications")
        .select("user_id")
        .eq("kind", "student.message")
        .gte("created_at", since.toISOString());
      if (error) throw new Error(`broadcast day read failed: ${error.message}`, { cause: error });
      return [...new Set(((data ?? []) as { user_id: string }[]).map((row) => row.user_id))];
    },

    // Marks the broadcast sent with how many students this run reached. The read is filtered to
    // `status = 'scheduled'` so a broadcast the composer cancelled in the race is never marked
    // sent; if the row was cancelled the update is a no-op. The service role writes directly:
    // RLS is bypassed and the set_updated_at trigger stamps the row.
    async markBroadcastSent(id: string, recipientsCount: number): Promise<void> {
      const { error } = await supabase
        .from("notification_broadcasts")
        .update({ status: "sent", sent_at: new Date().toISOString(), recipients_count: recipientsCount })
        .eq("id", id)
        .eq("status", "scheduled");
      if (error) throw new Error(`broadcast sent update failed: ${error.message}`, { cause: error });
    },
  };
}
