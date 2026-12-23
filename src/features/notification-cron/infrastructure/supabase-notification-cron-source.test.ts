import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { createSupabaseNotificationCronSource } from "./supabase-notification-cron-source";
import { blockFinishedWindow, membershipWindow, programStartWindow, reviewAnsweredSince, reviewUploadCutoff, studentTransferCutoff, WEEK_DONE_BATCH, BROADCASTS_BATCH, weekPublishedCutoff } from "../application/sweep";
import { cdmxDayStart } from "@/features/notifications/domain/schedule";

type Filter = [method: string, ...args: unknown[]];

// Chainable stand-in for the service-role client: it records the columns each table read asks for
// and every filter chained onto it, then answers with fixed rows — so a query naming a column the
// schema does not have, or missing the filters the rule needs, fails here. RPCs are answered from
// a name-keyed map and recorded the same way.
function fakeSupabase(tables: Record<string, unknown[] | ((filters: Filter[]) => unknown[])>, rpcResults: Record<string, unknown[]> = {}) {
  const selects: { table: string; columns: string | null; filters: Filter[] }[] = [];
  const rpcs: { name: string; params: unknown }[] = [];
  const from = (table: string) => {
    let entry: { table: string; columns: string | null; filters: Filter[] } | null = null;
    const record = (method: string, args: unknown[]) => {
      // A write chain (update) never selects first: the table is recorded on its first method.
      if (!entry) {
        entry = { table, columns: null, filters: [] };
        selects.push(entry);
      }
      entry.filters.push([method, ...args]);
      return api;
    };
    const api = {
      select(columns: string) {
        entry = { table, columns, filters: [] };
        selects.push(entry);
        return api;
      },
      eq: (...args: unknown[]) => record("eq", args),
      in: (...args: unknown[]) => record("in", args),
      not: (...args: unknown[]) => record("not", args),
      update: (...args: unknown[]) => record("update", args),
      order: () => api,
      gte: (...args: unknown[]) => record("gte", args),
      lte: (...args: unknown[]) => record("lte", args),
      lt: (...args: unknown[]) => record("lt", args),
      or: (...args: unknown[]) => record("or", args),
      limit: (...args: unknown[]) => record("limit", args),
      then: (resolve: (value: unknown) => unknown) => {
        const source = tables[table];
        const data = typeof source === "function" ? source(entry?.filters ?? []) : (source ?? []);
        resolve({ data, error: null });
      },
    };
    return api;
  };
  const rpc = (name: string, params: unknown) => {
    rpcs.push({ name, params });
    return { then: (resolve: (value: unknown) => unknown) => resolve({ data: rpcResults[name] ?? [], error: null }) };
  };
  return { client: { from, rpc } as never, selects, rpcs };
}

const NOW = new Date("2026-12-22T14:30:00.000Z");
const created = "2026-12-20T15:00:00.000Z";

describe("createSupabaseNotificationCronSource.pendingTransfers", () => {
  it("reads pending program and membership transfers with the columns their tables have", async () => {
    const { client, selects } = fakeSupabase({
      payments: [
        { id: "p-1", provider_session_id: "MS-AAAA1111", amount_mxn: 1200, email: "ana@example.com", user_id: null, created_at: created },
      ],
      membership_payments: [
        { id: "m-1", provider_ref: "MS-BBBB2222", amount_mxn: 900, user_id: "u-1", created_at: created },
      ],
      profiles: [{ user_id: "u-1", display_name: "Ana López" }],
    });

    const rows = await createSupabaseNotificationCronSource(client).pendingTransfers();

    const membership = selects.find((s) => s.table === "membership_payments");
    expect(membership?.columns).toBe("id, amount_mxn, user_id, created_at, provider_ref");
    expect(membership?.columns).not.toContain("email");
    const program = selects.find((s) => s.table === "payments");
    expect(program?.columns).toContain("email");

    expect(rows).toEqual([
      { id: "p-1", reference: "MS-AAAA1111", amountMxn: 1200, buyer: "ana@example.com", createdAt: new Date(created) },
      { id: "m-1", reference: "MS-BBBB2222", amountMxn: 900, buyer: "Ana López", createdAt: new Date(created) },
    ]);
  });
});

describe("createSupabaseNotificationCronSource.programStarts", () => {
  it("reads active enrollments of published programs starting today or tomorrow in Mexico City", async () => {
    const { today, tomorrow } = programStartWindow(NOW);
    const { client, selects } = fakeSupabase({
      enrollments: [{ id: "e-1", user_id: "u-1", starts_on: today, program: { title: "Sistema de Fuerza" } }],
    });

    const rows = await createSupabaseNotificationCronSource(client).programStarts(NOW);

    const select = selects.find((s) => s.table === "enrollments")!;
    expect(select.columns).toBe("id, user_id, starts_on, program:programs!inner(title)");
    expect(select.filters).toEqual([
      ["eq", "status", "active"],
      ["eq", "program.is_published", true],
      ["in", "starts_on", [today, tomorrow]],
    ]);
    expect(rows).toEqual([{ userId: "u-1", enrollmentId: "e-1", programTitle: "Sistema de Fuerza", startsOn: today }]);
  });
});

describe("createSupabaseNotificationCronSource.welcomeUpdates", () => {
  it("joins the welcome reads in code and keeps only visits earlier than the update", async () => {
    const { client, selects } = fakeSupabase({
      program_welcome_reads: [
        { user_id: "u-1", program_id: "p-1", seen_at: "2026-12-20T10:00:00.000000+00:00" },
        { user_id: "u-2", program_id: "p-1", seen_at: "2026-12-22T10:00:00.000000+00:00" },
      ],
      enrollments: [
        { user_id: "u-1", program_id: "p-1", program: { title: "Fuerza", welcome_updated_at: "2026-12-21T09:00:00.123456+00:00" } },
        { user_id: "u-2", program_id: "p-1", program: { title: "Fuerza", welcome_updated_at: "2026-12-21T09:00:00.123456+00:00" } },
        { user_id: "u-3", program_id: "p-2", program: { title: "Movilidad", welcome_updated_at: null } },
        { user_id: "u-4", program_id: "p-2", program: { title: "Movilidad", welcome_updated_at: "2026-12-21T09:00:00.123456+00:00" } },
      ],
    });

    const rows = await createSupabaseNotificationCronSource(client).welcomeUpdates();

    const reads = selects.find((s) => s.table === "program_welcome_reads")!;
    expect(reads.columns).toBe("user_id, program_id, seen_at");
    const enrollments = selects.find((s) => s.table === "enrollments")!;
    expect(enrollments.columns).toBe("user_id, program_id, program:programs!inner(title, welcome_updated_at)");
    expect(enrollments.filters).toEqual([
      ["eq", "status", "active"],
      ["eq", "program.is_published", true],
    ]);

    // u-1: she read before the update — notified. u-2: she read after — skipped. u-3: the welcome
    // was never set — skipped. u-4: she never opened it — skipped (T7b owns the "new" case).
    expect(rows).toEqual([
      {
        userId: "u-1",
        programId: "p-1",
        programTitle: "Fuerza",
        welcomeUpdatedAt: "2026-12-21T09:00:00.123456+00:00",
      },
    ]);
  });
});

describe("createSupabaseNotificationCronSource.membershipsEnding", () => {
  it("reads active memberships ending between yesterday and today+7 with their plan title", async () => {
    const { yesterday, lastDay } = membershipWindow(NOW);
    const { client, selects } = fakeSupabase({
      memberships: [{ id: "m-1", user_id: "u-1", ends_on: lastDay, auto_renew: false, plan: { title: "Membresía mensual" } }],
    });

    const rows = await createSupabaseNotificationCronSource(client).membershipsEnding(NOW);

    const select = selects.find((s) => s.table === "memberships")!;
    expect(select.columns).toBe("id, user_id, ends_on, auto_renew, plan:membership_plans!inner(title)");
    expect(select.filters).toEqual([
      ["eq", "status", "active"],
      ["gte", "ends_on", yesterday],
      ["lte", "ends_on", lastDay],
    ]);
    expect(rows).toEqual([
      { userId: "u-1", membershipId: "m-1", planTitle: "Membresía mensual", endsOn: lastDay, autoRenew: false },
    ]);
  });
});

describe("createSupabaseNotificationCronSource.pendingStudentTransfers", () => {
  it("reads transfer payments of signed-in students older than 48 h, without unneeded columns", async () => {
    const cutoff = studentTransferCutoff(NOW);
    const { client, selects } = fakeSupabase({
      payments: [{ id: "p-9", user_id: "u-1", provider_session_id: "MS-CCCC3333", amount_mxn: 1500, created_at: created }],
    });

    const rows = await createSupabaseNotificationCronSource(client).pendingStudentTransfers(NOW);

    const select = selects.find((s) => s.table === "payments")!;
    expect(select.columns).toBe("id, user_id, provider_session_id, amount_mxn, created_at");
    expect(select.columns).not.toContain("email");
    expect(select.filters).toEqual([
      ["eq", "provider", "transfer"],
      ["eq", "status", "pending"],
      ["not", "user_id", "is", null],
      ["lt", "created_at", cutoff.toISOString()],
    ]);
    expect(rows).toEqual([
      { id: "p-9", userId: "u-1", reference: "MS-CCCC3333", amountMxn: 1500, createdAt: new Date(created) },
    ]);
  });
});

// The week-done batch (T7b: S1). NOW is 14:30Z = 08:30 Mexico City on 2026-12-22, so `today` is
// 2026-12-22. Four students, one story each: u-1 mid-block with the next week published, u-2 on a
// week staff have not published, u-3 at the last week of a block she can step out of, u-4 with the
// next block's week still closed and her check-in answered.
const WEEK_DONE_TABLES = () => ({
  enrollments: [
    { id: "e-1", user_id: "u-1", program_id: "p-1", block_from: null, block_to: null, selected_at: "2026-12-01T10:00:00+00:00", starts_on: "2026-12-01", finished_on: null, program: { title: "Fuerza", weeks_per_block: 4, access_mode: "progress" } },
    { id: "e-2", user_id: "u-2", program_id: "p-2", block_from: null, block_to: null, selected_at: "2026-12-01T10:00:00+00:00", starts_on: "2026-12-01", finished_on: null, program: { title: "Movilidad", weeks_per_block: 4, access_mode: "months" } },
    { id: "e-3", user_id: "u-3", program_id: "p-3", block_from: 1, block_to: 2, selected_at: "2026-12-01T10:00:00+00:00", starts_on: "2026-12-01", finished_on: null, program: { title: "Progresiva", weeks_per_block: 4, access_mode: "progress" } },
    { id: "e-4", user_id: "u-4", program_id: "p-4", block_from: null, block_to: null, selected_at: "2026-12-01T10:00:00+00:00", starts_on: "2026-12-01", finished_on: null, program: { title: "Larga", weeks_per_block: 4, access_mode: "progress" } },
  ],
  program_positions: [
    { user_id: "u-1", program_id: "p-1", block_position: 1, week: 3 },
    { user_id: "u-2", program_id: "p-2", block_position: 1, week: 2 },
    { user_id: "u-3", program_id: "p-3", block_position: 1, week: 4 },
    { user_id: "u-4", program_id: "p-4", block_position: 1, week: 4 },
  ],
  onboarding_answers: [
    { user_id: "u-1", environment: "home", level: "basic" },
    { user_id: "u-2", environment: "gym", level: "basic" },
    { user_id: "u-3", environment: "home", level: "advanced" },
    { user_id: "u-4", environment: "home", level: "basic" },
  ],
  blocks: [
    { id: "b-1", program_id: "p-1", position: 1, title: "Bloque 1" },
    { id: "b-21", program_id: "p-2", position: 1, title: "Bloque 1" },
    { id: "b-31", program_id: "p-3", position: 1, title: "Bloque 1" },
    { id: "b-32", program_id: "p-3", position: 2, title: "Bloque 2" },
    { id: "b-41", program_id: "p-4", position: 1, title: "Bloque 1" },
    { id: "b-42", program_id: "p-4", position: 2, title: "Bloque 2" },
  ],
  weeks: [
    { block_id: "b-1", position: 3, is_published: true },
    { block_id: "b-1", position: 4, is_published: true },
    { block_id: "b-21", position: 2, is_published: false },
    { block_id: "b-31", position: 4, is_published: true },
    { block_id: "b-32", position: 1, is_published: true },
    { block_id: "b-41", position: 4, is_published: true },
    { block_id: "b-42", position: 1, is_published: false },
  ],
  block_templates: [
    { block_id: "b-1", week_offset: 0, template: { id: "t-1", environment: "home", level: "basic", is_published: true } },
    // An unpublished version and a version of another level never reach her days (the student
    // client cannot read them either).
    { block_id: "b-1", week_offset: 0, template: { id: "t-1-unpublished", environment: "gym", level: "basic", is_published: false } },
    { block_id: "b-1", week_offset: 0, template: { id: "t-1-advanced", environment: "home", level: "advanced", is_published: true } },
    { block_id: "b-21", week_offset: 0, template: { id: "t-21", environment: "gym", level: "basic", is_published: true } },
    { block_id: "b-31", week_offset: 0, template: { id: "t-31", environment: "home", level: "advanced", is_published: true } },
    { block_id: "b-41", week_offset: 0, template: { id: "t-41", environment: "home", level: "basic", is_published: true } },
  ],
  workout_days: [
    { workout_template_id: "t-1", day_index: 1, week_from: 1, week_to: 12 },
    { workout_template_id: "t-1", day_index: 2, week_from: 1, week_to: 12 },
    { workout_template_id: "t-1", day_index: 3, week_from: 1, week_to: 12 },
    { workout_template_id: "t-21", day_index: 1, week_from: 1, week_to: 12 },
    { workout_template_id: "t-21", day_index: 2, week_from: 1, week_to: 12 },
    { workout_template_id: "t-21", day_index: 3, week_from: 1, week_to: 12 },
    { workout_template_id: "t-31", day_index: 1, week_from: 1, week_to: 12 },
    { workout_template_id: "t-31", day_index: 2, week_from: 1, week_to: 12 },
    { workout_template_id: "t-31", day_index: 3, week_from: 1, week_to: 12 },
    { workout_template_id: "t-31", day_index: 4, week_from: 1, week_to: 12 },
    { workout_template_id: "t-31", day_index: 5, week_from: 1, week_to: 12 },
    { workout_template_id: "t-41", day_index: 1, week_from: 1, week_to: 12 },
    { workout_template_id: "t-41", day_index: 2, week_from: 1, week_to: 12 },
    { workout_template_id: "t-41", day_index: 3, week_from: 1, week_to: 12 },
  ],
  workout_sessions: [
    { enrollment_id: "e-1", block_position: 1, week: 3, day_index: 1 },
    { enrollment_id: "e-1", block_position: 1, week: 3, day_index: 2 },
    { enrollment_id: "e-1", block_position: 1, week: 3, day_index: 3 },
    { enrollment_id: "e-2", block_position: 1, week: 2, day_index: 1 },
    { enrollment_id: "e-3", block_position: 1, week: 4, day_index: 1 },
    { enrollment_id: "e-3", block_position: 1, week: 4, day_index: 2 },
    { enrollment_id: "e-3", block_position: 1, week: 4, day_index: 3 },
    { enrollment_id: "e-3", block_position: 1, week: 4, day_index: 4 },
    { enrollment_id: "e-3", block_position: 1, week: 4, day_index: 5 },
    { enrollment_id: "e-4", block_position: 1, week: 4, day_index: 1 },
    { enrollment_id: "e-4", block_position: 1, week: 4, day_index: 2 },
    { enrollment_id: "e-4", block_position: 1, week: 4, day_index: 3 },
  ],
  check_ins: [{ enrollment_id: "e-4", block_position: 1, week: 4 }],
});

describe("createSupabaseNotificationCronSource.weekDoneCandidates", () => {
  it("reads the batch with the active-enrollment bounds and mirrors the app's week rules", async () => {
    const { client, selects } = fakeSupabase(WEEK_DONE_TABLES());

    const rows = await createSupabaseNotificationCronSource(client).weekDoneCandidates(NOW);

    const batch = selects.find((s) => s.table === "enrollments")!;
    expect(batch.columns).toBe(
      "id, user_id, program_id, block_from, block_to, selected_at, starts_on, finished_on, program:programs!inner(title, weeks_per_block, access_mode)",
    );
    expect(batch.filters).toEqual([
      ["eq", "status", "active"],
      ["eq", "program.is_published", true],
      ["lte", "starts_on", "2026-12-22"],
      ["or", "ends_on.is.null,ends_on.gte.2026-12-22"],
      ["limit", WEEK_DONE_BATCH],
    ]);
    expect(selects.find((s) => s.table === "program_positions")!.filters).toEqual([["in", "user_id", ["u-1", "u-2", "u-3", "u-4"]]]);
    expect(selects.find((s) => s.table === "onboarding_answers")!.columns).toBe("user_id, environment, level");
    expect(selects.find((s) => s.table === "weeks")!.columns).toBe("block_id, position, is_published");
    expect(selects.find((s) => s.table === "block_templates")!.columns).toBe(
      "block_id, week_offset, template:workout_templates!inner(id, environment, level, is_published)",
    );
    expect(selects.find((s) => s.table === "workout_sessions")!.filters).toEqual([
      ["in", "enrollment_id", ["e-1", "e-2", "e-3", "e-4"]],
      ["not", "completed_at", "is", null],
    ]);
    expect(selects.find((s) => s.table === "check_ins")!.filters).toEqual([
      ["in", "enrollment_id", ["e-1", "e-2", "e-3", "e-4"]],
      ["eq", "scope", "week"],
    ]);

    // u-1: week 3 done, next week of her block published, no check-in yet — the combined notice.
    // u-2: her week is not published, so she is skipped. u-3: week 4 done and the first week of the
    // block she bought is published. u-4: the next block's week 1 is still closed and she answered.
    expect(rows).toEqual([
      { userId: "u-1", enrollmentId: "e-1", blockPosition: 1, week: 3, weekDone: true, next: true, checkinDone: false },
      { userId: "u-2", enrollmentId: "e-2", blockPosition: 1, week: 2, weekDone: false, next: true, checkinDone: false },
      { userId: "u-3", enrollmentId: "e-3", blockPosition: 1, week: 4, weekDone: true, next: true, checkinDone: false },
      { userId: "u-4", enrollmentId: "e-4", blockPosition: 1, week: 4, weekDone: true, next: false, checkinDone: true },
    ]);
  });

  it("answers nothing when the batch is empty, without reading anything else", async () => {
    const { client, selects } = fakeSupabase({ enrollments: [] });

    const rows = await createSupabaseNotificationCronSource(client).weekDoneCandidates(NOW);

    expect(rows).toEqual([]);
    expect(selects).toHaveLength(1);
  });
});

describe("createSupabaseNotificationCronSource.weekPublishedCandidates", () => {
  // NOW is 14:30Z on 2026-12-22, so the 24 h bound is 2026-12-21T14:30Z and `today` is 2026-12-22.
  // u-1 and u-2 sit on the same week of the same program that was stamped 4 h ago; u-3 sits on a
  // week whose row was stamped recently but staff have closed again (the gate), so it stays
  // unreadable; u-4 is on a block the weeks read knows nothing about (stamp older than the bound).
  const WEEK_PUBLISHED_TABLES = () => ({
    enrollments: [
      { id: "e-1", user_id: "u-1", program_id: "p-1", block_from: null, block_to: null, selected_at: "2026-12-01T10:00:00+00:00", starts_on: "2026-12-01", finished_on: null, program: { title: "Fuerza", weeks_per_block: 4, access_mode: "months" } },
      { id: "e-2", user_id: "u-2", program_id: "p-1", block_from: null, block_to: null, selected_at: "2026-12-01T10:00:00+00:00", starts_on: "2026-12-01", finished_on: null, program: { title: "Fuerza", weeks_per_block: 4, access_mode: "months" } },
      { id: "e-3", user_id: "u-3", program_id: "p-2", block_from: null, block_to: null, selected_at: "2026-12-01T10:00:00+00:00", starts_on: "2026-12-01", finished_on: null, program: { title: "Movilidad", weeks_per_block: 4, access_mode: "months" } },
      { id: "e-4", user_id: "u-4", program_id: "p-2", block_from: null, block_to: null, selected_at: "2026-12-01T10:00:00+00:00", starts_on: "2026-12-01", finished_on: null, program: { title: "Movilidad", weeks_per_block: 4, access_mode: "months" } },
    ],
    program_positions: [
      { user_id: "u-1", program_id: "p-1", block_position: 1, week: 3 },
      { user_id: "u-2", program_id: "p-1", block_position: 1, week: 3 },
      { user_id: "u-3", program_id: "p-2", block_position: 1, week: 2 },
      { user_id: "u-4", program_id: "p-2", block_position: 1, week: 1 },
    ],
    blocks: [
      { id: "b-1", program_id: "p-1", position: 1, title: "Bloque 1" },
      { id: "b-2", program_id: "p-2", position: 1, title: "Bloque 1" },
    ],
    weeks: [
      { id: "w-pub", block_id: "b-1", position: 3, is_published: true, published_at: "2026-12-22T10:30:00.000000+00:00" },
      { id: "w-gate", block_id: "b-2", position: 2, is_published: false, published_at: "2026-12-22T09:00:00.000000+00:00" },
    ],
  });

  it("reads the batch with the active-enrollment bounds and the weeks stamped inside the window", async () => {
    const cutoff = weekPublishedCutoff(NOW);
    const { client, selects } = fakeSupabase(WEEK_PUBLISHED_TABLES());

    const rows = await createSupabaseNotificationCronSource(client).weekPublishedCandidates(NOW);

    const batch = selects.find((s) => s.table === "enrollments")!;
    expect(batch.columns).toBe(
      "id, user_id, program_id, block_from, block_to, selected_at, starts_on, finished_on, program:programs!inner(title, weeks_per_block, access_mode)",
    );
    expect(batch.filters).toEqual([
      ["eq", "status", "active"],
      ["eq", "program.is_published", true],
      ["lte", "starts_on", "2026-12-22"],
      ["or", "ends_on.is.null,ends_on.gte.2026-12-22"],
      ["limit", WEEK_DONE_BATCH],
    ]);
    expect(selects.find((s) => s.table === "program_positions")!.filters).toEqual([["in", "user_id", ["u-1", "u-2", "u-3", "u-4"]]]);
    expect(selects.find((s) => s.table === "blocks")!.filters).toEqual([["in", "program_id", ["p-1", "p-2"]]]);
    const weeks = selects.find((s) => s.table === "weeks")!;
    expect(weeks.columns).toBe("id, block_id, position, is_published, published_at");
    expect(weeks.filters).toEqual([
      ["in", "block_id", ["b-1", "b-2"]],
      ["in", "position", [3, 2, 1]],
      ["gte", "published_at", cutoff.toISOString()],
    ]);

    // u-1 and u-2 share the freshly stamped week; u-3's week was stamped but is closed again (the
    // gate `program_week_published` reads over the same row, so it is false here); u-4's week has
    // no row inside the bound at all.
    expect(rows).toEqual([
      { userId: "u-1", enrollmentId: "e-1", weekId: "w-pub", week: 3, publishedAt: new Date("2026-12-22T10:30:00.000Z"), readable: true },
      { userId: "u-2", enrollmentId: "e-2", weekId: "w-pub", week: 3, publishedAt: new Date("2026-12-22T10:30:00.000Z"), readable: true },
      { userId: "u-3", enrollmentId: "e-3", weekId: "w-gate", week: 2, publishedAt: new Date("2026-12-22T09:00:00.000Z"), readable: false },
    ]);
  });

  it("answers nothing when the batch is empty, without reading anything else", async () => {
    const { client, selects } = fakeSupabase({ enrollments: [] });

    const rows = await createSupabaseNotificationCronSource(client).weekPublishedCandidates(NOW);

    expect(rows).toEqual([]);
    expect(selects).toHaveLength(1);
  });
});

describe("createSupabaseNotificationCronSource.awaitingUploadReviews", () => {
  it("reads reviews still waiting for their video 48 h after the payment, without display names", async () => {
    const cutoff = reviewUploadCutoff(NOW);
    const { client, selects } = fakeSupabase({
      technique_reviews: [{ id: "r-1", user_id: "u-1", exercise: "Sentadilla búlgara", paid_at: cutoff.toISOString() }],
    });

    const rows = await createSupabaseNotificationCronSource(client).awaitingUploadReviews(NOW);

    const select = selects.find((s) => s.table === "technique_reviews")!;
    expect(select.columns).toBe("id, user_id, exercise, paid_at");
    expect(select.columns).not.toContain("note");
    expect(select.columns).not.toContain("answer");
    expect(select.filters).toEqual([
      ["eq", "status", "awaiting_upload"],
      ["not", "user_id", "is", null],
      ["lt", "paid_at", cutoff.toISOString()],
    ]);
    expect(rows).toEqual([{ id: "r-1", userId: "u-1", exercise: "Sentadilla búlgara", paidAt: new Date(cutoff.toISOString()) }]);
  });

  it("answers nothing when no review is waiting that long", async () => {
    const { client, selects } = fakeSupabase({ technique_reviews: [] });

    const rows = await createSupabaseNotificationCronSource(client).awaitingUploadReviews(NOW);

    expect(rows).toEqual([]);
    expect(selects).toHaveLength(1);
  });
});

describe("createSupabaseNotificationCronSource.answeredReviews", () => {
  it("reads answers of the last 7 days with the answer text left behind", async () => {
    const since = reviewAnsweredSince(NOW);
    const { client, selects } = fakeSupabase({
      technique_reviews: [{ id: "r-2", user_id: "u-2", exercise: null, answered_at: since.toISOString() }],
    });

    const rows = await createSupabaseNotificationCronSource(client).answeredReviews(NOW);

    const select = selects.find((s) => s.table === "technique_reviews")!;
    expect(select.columns).toBe("id, user_id, exercise, answered_at");
    expect(/\banswer\b/.test(select.columns ?? "")).toBe(false);
    expect(select.filters).toEqual([
      ["eq", "status", "answered"],
      ["not", "user_id", "is", null],
      ["gte", "answered_at", since.toISOString()],
    ]);
    expect(rows).toEqual([{ id: "r-2", userId: "u-2", exercise: null, answeredAt: new Date(since.toISOString()) }]);
  });

  it("answers nothing when no answer is inside the window", async () => {
    const { client, selects } = fakeSupabase({ technique_reviews: [] });

    const rows = await createSupabaseNotificationCronSource(client).answeredReviews(NOW);

    expect(rows).toEqual([]);
    expect(selects).toHaveLength(1);
  });
});

describe("createSupabaseNotificationCronSource.finishedBlocks", () => {
  it("reads finished enrollments of progress programs with yesterday as the bound", async () => {
    const cutoff = blockFinishedWindow(NOW).cutoff;
    // The candidates read carries the `finished_on` bound; the related read of the same table does
    // not, so the fake tells them apart by the filters the test records.
    const { client, selects } = fakeSupabase({
      enrollments: (filters) =>
        filters.some(([method, column]) => method === "lte" && column === "finished_on")
          ? [
              { id: "f-1", user_id: "uf-1", program_id: "pf-1", block_from: 1, block_to: 2, selected_at: null, starts_on: "2026-11-01", finished_on: cutoff, program: { title: "Progresiva", weeks_per_block: 4, access_mode: "progress" } },
              { id: "f-2", user_id: "uf-2", program_id: "pf-2", block_from: 1, block_to: 4, selected_at: null, starts_on: "2026-11-01", finished_on: cutoff, program: { title: "Largo", weeks_per_block: 4, access_mode: "progress" } },
              { id: "f-3", user_id: "uf-3", program_id: "pf-3", block_from: null, block_to: null, selected_at: null, starts_on: "2026-11-01", finished_on: "2026-12-20", program: { title: "Entero", weeks_per_block: 4, access_mode: "progress" } },
            ]
          : [
              { id: "f-1", user_id: "uf-1", program_id: "pf-1", status: "active", block_from: 1, block_to: 2 },
              { id: "f-2", user_id: "uf-2", program_id: "pf-2", status: "active", block_from: 1, block_to: 4 },
              { id: "f-2b", user_id: "uf-2", program_id: "pf-2", status: "active", block_from: 5, block_to: 5 },
              { id: "f-3", user_id: "uf-3", program_id: "pf-3", status: "active", block_from: null, block_to: null },
            ],
      blocks: [
        { program_id: "pf-1", position: 1 },
        { program_id: "pf-1", position: 2 },
        { program_id: "pf-1", position: 3 },
        { program_id: "pf-1", position: 4 },
        { program_id: "pf-2", position: 1 },
        { program_id: "pf-2", position: 2 },
        { program_id: "pf-2", position: 3 },
        { program_id: "pf-2", position: 4 },
        { program_id: "pf-2", position: 5 },
        { program_id: "pf-2", position: 6 },
        { program_id: "pf-2", position: 7 },
        { program_id: "pf-2", position: 8 },
        { program_id: "pf-3", position: 1 },
        { program_id: "pf-3", position: 2 },
        { program_id: "pf-3", position: 3 },
        { program_id: "pf-3", position: 4 },
      ],
    });

    const rows = await createSupabaseNotificationCronSource(client).finishedBlocks(NOW);

    const batch = selects.find((s) => s.table === "enrollments" && s.filters.some(([method]) => method === "lte"))!;
    expect(batch.columns).toBe("id, user_id, program_id, block_from, block_to, finished_on, program:programs!inner(title, access_mode)");
    expect(batch.filters).toEqual([
      ["eq", "status", "active"],
      ["not", "finished_on", "is", null],
      ["lte", "finished_on", cutoff],
      ["eq", "program.access_mode", "progress"],
      ["eq", "program.is_published", true],
      ["limit", 100],
    ]);

    // f-1: nothing else active and block 3 left to buy — the notice. f-2: she keeps another active
    // enrollment of the program. f-3: she bought the whole program, no block left.
    expect(rows).toEqual([
      { userId: "uf-1", enrollmentId: "f-1", programTitle: "Progresiva", finishedOn: cutoff, otherActiveEnrollment: false, nextBlock: 3 },
      { userId: "uf-2", enrollmentId: "f-2", programTitle: "Largo", finishedOn: cutoff, otherActiveEnrollment: true, nextBlock: 6 },
      { userId: "uf-3", enrollmentId: "f-3", programTitle: "Entero", finishedOn: "2026-12-20", otherActiveEnrollment: false, nextBlock: null },
    ]);
  });

  it("answers nothing when no enrollment finished by yesterday", async () => {
    const { client, selects } = fakeSupabase({ enrollments: (filters) => (filters.some(([method]) => method === "lte") ? [] : []) });

    const rows = await createSupabaseNotificationCronSource(client).finishedBlocks(NOW);

    expect(rows).toEqual([]);
    expect(selects).toHaveLength(1);
  });
});

describe("createSupabaseNotificationCronSource.scheduledBroadcasts", () => {
  it("reads the scheduled broadcasts due now with their author, oldest first, bounded to the batch (T9a: S3)", async () => {
    const row = { id: "nb-1", title: "Aviso", body: "Cuerpo", url: "/app/avisos", audience: { kind: "all" }, created_by: "bc-1" };
    const { client, selects } = fakeSupabase({ notification_broadcasts: [row] });

    const rows = await createSupabaseNotificationCronSource(client).scheduledBroadcasts(NOW);

    const select = selects.find((s) => s.table === "notification_broadcasts")!;
    expect(select.columns).toBe("id, title, body, url, audience, created_by");
    expect(select.filters).toEqual([
      ["eq", "status", "scheduled"],
      ["lte", "scheduled_at", NOW.toISOString()],
      ["limit", BROADCASTS_BATCH],
    ]);
    expect(rows).toEqual([
      { id: "nb-1", title: "Aviso", body: "Cuerpo", url: "/app/avisos", audience: { kind: "all" }, createdBy: "bc-1" },
    ]);
  });

  it("carries a missing author as null createdBy", async () => {
    const { client } = fakeSupabase({
      notification_broadcasts: [{ id: "nb-2", title: "Aviso", body: "Cuerpo", url: "/app", audience: {}, created_by: null }],
    });

    const rows = await createSupabaseNotificationCronSource(client).scheduledBroadcasts(NOW);

    expect(rows[0]!.createdBy).toBeNull();
  });
});

describe("createSupabaseNotificationCronSource.broadcastAudience", () => {
  it("resolves the audience through the broadcast_recipients rpc", async () => {
    const { client, rpcs } = fakeSupabase(
      {},
      { broadcast_recipients: [{ user_id: "u-1" }, { user_id: "u-2" }] },
    );

    const rows = await createSupabaseNotificationCronSource(client).broadcastAudience({ kind: "all" });

    expect(rpcs).toEqual([{ name: "broadcast_recipients", params: { p_audience: { kind: "all" } } }]);
    expect(rows).toEqual(["u-1", "u-2"]);
  });
});

describe("createSupabaseNotificationCronSource.broadcastedTodaySince", () => {
  it("reads the distinct users of the student.message notices since the CDMX day start", async () => {
    const since = cdmxDayStart(NOW);
    const { client, selects } = fakeSupabase({
      notifications: [{ user_id: "u-1" }, { user_id: "u-1" }, { user_id: "u-2" }],
    });

    const rows = await createSupabaseNotificationCronSource(client).broadcastedTodaySince(since);

    const select = selects.find((s) => s.table === "notifications")!;
    expect(select.columns).toBe("user_id");
    expect(select.filters).toEqual([
      ["eq", "kind", "student.message"],
      ["gte", "created_at", since.toISOString()],
    ]);
    expect(rows).toEqual(["u-1", "u-2"]);
  });
});

describe("createSupabaseNotificationCronSource.markBroadcastSent", () => {
  it("marks only the scheduled row sent with the count and the timestamp", async () => {
    const { client, selects } = fakeSupabase({});

    await createSupabaseNotificationCronSource(client).markBroadcastSent("nb-1", 12);

    const update = selects.find((s) => s.table === "notification_broadcasts")!;
    expect(update.filters).toEqual([
      ["update", { status: "sent", sent_at: expect.any(String), recipients_count: 12 }],
      ["eq", "id", "nb-1"],
      ["eq", "status", "scheduled"],
    ]);
  });
});
