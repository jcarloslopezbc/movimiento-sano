import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import { createSupabaseDashboardSource } from "@/features/alerts/infrastructure/supabase-alert-repository";
import { createSupabaseProgressRepository } from "@/features/progress/infrastructure/supabase-progress-repository";
import { createSupabaseWorkoutRepository } from "@/features/workout-session/infrastructure/supabase-workout-repository";

vi.mock("server-only", () => ({}));

type Row = {
  id: string;
  user_id: string;
  program_id: string;
  starts_on: string;
  created_at: string;
  selected_at: string | null;
  program: { title: string; is_published: boolean };
};

const base = {};

function row(id: string, startsOn: string, selectedAt: string | null): Row {
  return {
    ...base,
    id,
    user_id: "u1",
    program_id: `p-${id}`,
    starts_on: startsOn,
    created_at: startsOn,
    selected_at: selectedAt,
    program: { title: `Programa ${id}`, is_published: true },
  } as Row;
}

// A tiny stand-in for the PostgREST builder: it keeps the rows, applies every `.order()` like Postgres
// does (nulls last on a descending order unless told otherwise) and honours `.limit()`.
function fakeSupabase(rows: Row[], position: (target: string, program: string) => unknown[] = () => []): SupabaseClient {
  const orders: { column: string; ascending: boolean; nullsFirst: boolean }[] = [];
  const filters: ((row: Row) => boolean)[] = [];
  let limit = Infinity;
  const result = () => {
    const sorted = rows.filter((row) => filters.every((filter) => filter(row))).sort((a, b) => {
      for (const { column, ascending, nullsFirst } of orders) {
        const x = (a as unknown as Record<string, string | null>)[column] as string | null;
        const y = (b as unknown as Record<string, string | null>)[column] as string | null;
        if (x === y) continue;
        if (x === null) return nullsFirst ? -1 : 1;
        if (y === null) return nullsFirst ? 1 : -1;
        return (x < y ? -1 : 1) * (ascending ? 1 : -1);
      }
      return 0;
    });
    return sorted.slice(0, limit);
  };
  const builder: Record<string, unknown> = {
    select: () => builder,
    eq: () => builder,
    lte: (column: string, value: string) => {
      filters.push((row) => String((row as unknown as Record<string, string | null>)[column]) <= value);
      return builder;
    },
    or: () => builder,
    order: (column: string, options?: { ascending?: boolean; nullsFirst?: boolean }) => {
      const ascending = options?.ascending ?? true;
      // PostgREST default: nulls first when descending, last when ascending.
      orders.push({ column, ascending, nullsFirst: options?.nullsFirst ?? !ascending });
      return builder;
    },
    limit: (n: number) => {
      limit = n;
      return builder;
    },
    maybeSingle: async () => ({ data: result()[0] ?? null, error: null }),
    then: (resolve: (value: unknown) => unknown) => resolve({ data: result(), error: null }),
  };
  const rpc = async (name: string, args: { programs?: string[]; targets?: string[]; target?: string; program?: string }) => {
    if (name === "program_block_counts") return { data: (args.programs ?? []).map((program_id) => ({ program_id, block_count: 8 })), error: null };
    if (name === "program_position") return { data: position(args.target!, args.program!), error: null };
    if (name === "program_positions_of") {
      const rows = (args.targets ?? []).flatMap((target, index) => position(target, args.programs![index]!).map((row) => ({ user_id: target, ...(row as object) })));
      return { data: rows, error: null };
    }
    return { data: 8, error: null };
  };
  return { from: () => builder, rpc: vi.fn(rpc) } as unknown as SupabaseClient;
}

const today = "2026-12-09";
const earlier = row("earlier", "2026-12-01", null);
const later = row("later", "2026-12-05", null);

type Reader = { name: string; activeId: (rows: Row[]) => Promise<string | undefined> };

const readers: Reader[] = [
  {
    name: "Today (workout session)",
    activeId: async (rows) => (await createSupabaseWorkoutRepository(fakeSupabase(rows)).activeEnrollment("u1", today))?.id,
  },
  {
    name: "Progress",
    activeId: async (rows) => (await createSupabaseProgressRepository(fakeSupabase(rows)).activeEnrollment("u1", today))?.id,
  },
  {
    name: "the alerts dashboard",
    activeId: async (rows) => {
      const source = createSupabaseDashboardSource(fakeSupabase(rows), { emails: async () => new Map(), pendingTransfers: async () => [] as never });
      return (await source.activeStudents(today))[0]?.enrollmentId;
    },
  },
];

describe.each(readers)("the active enrollment of $name", ({ activeId }) => {
  it("is the latest started when she has not chosen any", async () => {
    expect(await activeId([earlier, later])).toBe("later");
  });

  it("is the one she chose, even when another started later", async () => {
    expect(await activeId([row("earlier", "2026-12-01", "2026-12-08T10:00:00Z"), later])).toBe("earlier");
  });

  it("is the latest chosen when she chose several", async () => {
    const rows = [row("a", "2026-12-01", "2026-12-07T10:00:00Z"), row("b", "2026-12-02", "2026-12-08T10:00:00Z"), later];
    expect(await activeId(rows)).toBe("b");
  });

  it("is the latest started among those chosen at the same moment", async () => {
    const rows = [row("a", "2026-12-01", "2026-12-08T10:00:00Z"), row("b", "2026-12-04", "2026-12-08T10:00:00Z")];
    expect(await activeId(rows)).toBe("b");
  });
});

// Decision 2026-12-22: the dashboard also shows active enrollments whose program has not started
// yet (the 2027-01-15 launch), so the coach sees who has already enrolled.
describe("the coach dashboard before the program starts", () => {
  it("includes an active enrollment that starts in the future", async () => {
    const future = { ...row("future", "2027-01-15", null), user_id: "u1" };
    const source = createSupabaseDashboardSource(fakeSupabase([future]), { emails: async () => new Map(), pendingTransfers: async () => [] as never });
    expect(await source.activeStudents(today)).toEqual([expect.objectContaining({ enrollmentId: "future", userId: "u1", startsOn: "2027-01-15" })]);
  });

  // Verifier finding B1: a pre-start purchase must not hide the program she is already doing.
  it("keeps her started enrollment over an unselected future one", async () => {
    const current = { ...row("cur", "2026-10-01", null), user_id: "u1" };
    const future = { ...row("fut", "2027-01-15", null), user_id: "u1" };
    const source = createSupabaseDashboardSource(fakeSupabase([future, current]), { emails: async () => new Map(), pendingTransfers: async () => [] as never });
    expect(await source.activeStudents(today)).toEqual([expect.objectContaining({ enrollmentId: "cur", userId: "u1", startsOn: "2026-10-01" })]);
  });

  it("keeps her chose current enrollment over a future one", async () => {
    const current = { ...row("cur", "2026-10-01", "2026-12-01T00:00:00Z"), user_id: "u1" };
    const future = { ...row("fut", "2027-01-15", null), user_id: "u1" };
    const source = createSupabaseDashboardSource(fakeSupabase([future, current]), { emails: async () => new Map(), pendingTransfers: async () => [] as never });
    expect(await source.activeStudents(today)).toEqual([expect.objectContaining({ enrollmentId: "cur", userId: "u1" })]);
  });
});

describe("the coach dashboard list", () => {
  it("stays ordered by the latest started student, whatever program each one chose", async () => {
    const chose = { ...row("ana", "2026-12-01", "2026-12-08T10:00:00Z"), user_id: "ana" };
    const newest = { ...row("bea", "2026-12-05", null), user_id: "bea" };
    const source = createSupabaseDashboardSource(fakeSupabase([chose, newest]), { emails: async () => new Map(), pendingTransfers: async () => [] as never });
    expect((await source.activeStudents(today)).map((student) => student.userId)).toEqual(["bea", "ana"]);
  });
});

// odd/tasks/e21-week-by-completion.md S2: the coach sees the stored position the student sees.
describe("the coach dashboard positions", () => {
  it("are each student's stored position, in the enrollment that holds her block, read in one call", async () => {
    const rows = Array.from({ length: 3 }, (_, index) => ({ ...row(`e${index}`, "2026-12-01", null), user_id: `u${index}` }));
    const supabase = fakeSupabase(rows, (target) => [{ block_position: 2, week: 3, enrollment_id: `held-${target}` }]);
    const source = createSupabaseDashboardSource(supabase, { emails: async () => new Map(), pendingTransfers: async () => [] as never });
    const students = await source.activeStudents(today);
    expect(students.map((student) => [student.userId, student.enrollmentId, student.position])).toEqual(
      expect.arrayContaining([
        ["u0", "held-u0", { blockPosition: 2, weekInBlock: 3 }],
        ["u1", "held-u1", { blockPosition: 2, weekInBlock: 3 }],
        ["u2", "held-u2", { blockPosition: 2, weekInBlock: 3 }],
      ]),
    );
    expect(supabase.rpc).toHaveBeenCalledTimes(1);
    expect(supabase.rpc).toHaveBeenCalledWith("program_positions_of", { targets: expect.arrayContaining(["u0", "u1", "u2"]), programs: expect.arrayContaining(["p-e0", "p-e1", "p-e2"]) });
  });

  it("are none for a student without a position", async () => {
    const source = createSupabaseDashboardSource(fakeSupabase([row("e0", "2026-12-01", null)]), { emails: async () => new Map(), pendingTransfers: async () => [] as never });
    expect((await source.activeStudents(today))[0]).toMatchObject({ enrollmentId: "e0", position: null });
  });
});

// Review R3-002 (odd/tasks/e21-week-by-completion.md S2): Today's enrollment carries her stored position,
// and its id is the enrollment holding her block (sessions and check-ins go there), not the chosen one.
describe("Today's enrollment position", () => {
  it("is the stored position, in the enrollment that holds her block", async () => {
    const supabase = fakeSupabase([row("bought-later", "2026-12-05", null), row("holds-block", "2026-11-01", null)], () => [
      { block_position: 1, week: 4, enrollment_id: "holds-block" },
    ]);
    const enrollment = await createSupabaseWorkoutRepository(supabase).activeEnrollment("u1", today);
    expect(enrollment).toMatchObject({ id: "holds-block", position: { blockPosition: 1, weekInBlock: 4 } });
    expect(supabase.rpc).toHaveBeenCalledWith("program_position", { target: "u1", program: "p-bought-later" });
  });

  it("keeps the chosen enrollment and has no position when the database gives none", async () => {
    const enrollment = await createSupabaseWorkoutRepository(fakeSupabase([row("only", "2026-12-01", null)])).activeEnrollment("u1", today);
    expect(enrollment).toMatchObject({ id: "only", position: null });
  });
});
