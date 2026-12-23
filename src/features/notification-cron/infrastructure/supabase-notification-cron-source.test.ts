import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { createSupabaseNotificationCronSource } from "./supabase-notification-cron-source";
import { membershipWindow, programStartWindow, studentTransferCutoff } from "../application/sweep";

type Filter = [method: string, ...args: unknown[]];

// Chainable stand-in for the service-role client: it records the columns each table read asks for
// and every filter chained onto it, then answers with fixed rows — so a query naming a column the
// schema does not have, or missing the filters the rule needs, fails here.
function fakeSupabase(tables: Record<string, unknown[]>) {
  const selects: { table: string; columns: string; filters: Filter[] }[] = [];
  const from = (table: string) => {
    let entry: { table: string; columns: string; filters: Filter[] } | null = null;
    const record = (method: string, args: unknown[]) => {
      entry?.filters.push([method, ...args]);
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
      order: () => api,
      gte: (...args: unknown[]) => record("gte", args),
      lte: (...args: unknown[]) => record("lte", args),
      lt: (...args: unknown[]) => record("lt", args),
      then: (resolve: (value: unknown) => unknown) => resolve({ data: tables[table] ?? [], error: null }),
    };
    return api;
  };
  return { client: { from } as never, selects };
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
