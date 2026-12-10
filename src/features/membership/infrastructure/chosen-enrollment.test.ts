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

const base = { unlock_offset: 0, block_from: null, block_to: null };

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
function fakeSupabase(rows: Row[]): SupabaseClient {
  const orders: { column: string; ascending: boolean; nullsFirst: boolean }[] = [];
  let limit = Infinity;
  const result = () => {
    const sorted = [...rows].sort((a, b) => {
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
    lte: () => builder,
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
  const rpc = async (name: string, args: { programs?: string[] }) =>
    name === "program_block_counts" ? { data: (args.programs ?? []).map((program_id) => ({ program_id, block_count: 8 })), error: null } : { data: 8, error: null };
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

describe("the coach dashboard list", () => {
  it("stays ordered by the latest started student, whatever program each one chose", async () => {
    const chose = { ...row("ana", "2026-12-01", "2026-12-08T10:00:00Z"), user_id: "ana" };
    const newest = { ...row("bea", "2026-12-05", null), user_id: "bea" };
    const source = createSupabaseDashboardSource(fakeSupabase([chose, newest]), { emails: async () => new Map(), pendingTransfers: async () => [] as never });
    expect((await source.activeStudents(today)).map((student) => student.userId)).toEqual(["bea", "ana"]);
  });
});

describe("the coach dashboard block counts", () => {
  it("are read with one call however many programs the students follow", async () => {
    const rows = Array.from({ length: 30 }, (_, index) => ({ ...row(`e${index}`, "2026-12-01", null), user_id: `u${index}` }));
    const supabase = fakeSupabase(rows);
    const source = createSupabaseDashboardSource(supabase, { emails: async () => new Map(), pendingTransfers: async () => [] as never });
    const students = await source.activeStudents(today);
    expect(students).toHaveLength(30);
    expect(students.every((student) => student.blockCount === 8)).toBe(true);
    expect(supabase.rpc).toHaveBeenCalledTimes(1);
  });
});
