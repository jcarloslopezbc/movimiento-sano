import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => undefined }));

// The Supabase client stub the module under test reads through: `select(…, { count: "exact" })`
// answers the exact unread count, everything else the latest rows.
const stub = vi.hoisted(() => ({ client: undefined as object | undefined }));
vi.mock("@/shared/infrastructure/supabase/server", () => ({
  createServerSupabase: async () => stub.client,
}));

import { loadInbox, loadUnreadCount } from "./student-inbox";

type StubOptions = {
  rows: { id: string; title: string; body: string; url: string; read_at: string | null; created_at: string }[];
  unread?: number;
  unreadError?: { message: string };
};

function createSupabaseStub(options: StubOptions) {
  return {
    from(table: string) {
      if (table !== "notifications") throw new Error(`unexpected table ${table}`);
      let query: { count?: string; head?: boolean } = {};
      const builder = {
        select(columns: string, queryOptions?: { count?: string; head?: boolean }) {
          if (!columns.includes("id")) throw new Error("the count reads the id column");
          query = queryOptions ?? {};
          return builder;
        },
        order() {
          return builder;
        },
        limit() {
          return builder;
        },
        is(_column: string, value: unknown) {
          if (value !== null) throw new Error("the count only filters read_at is null");
          return builder;
        },
        then(onFulfilled: (result: { data: unknown; count: number | null; error: unknown }) => unknown) {
          const result =
            query.count === "exact"
              ? { data: null, count: options.unreadError ? null : (options.unread ?? 0), error: options.unreadError ?? null }
              : { data: options.rows, count: null, error: null };
          return Promise.resolve(onFulfilled(result));
        },
      };
      return builder;
    },
  };
}

function rows(unreadOf: number[], total = 50) {
  return Array.from({ length: total }, (_, i) => ({
    id: `n-${i}`,
    title: "Pago confirmado",
    body: "Tu programa ya está activo.",
    url: "/app",
    read_at: unreadOf.includes(i) ? null : "2026-12-22T10:00:00Z",
    created_at: "2026-12-22T09:00:00Z",
  }));
}

// T3 R3-004/R4-003: the inbox badge and the nav badge must agree, so the unread count is the exact
// count (same query the badge uses), not the unread rows among the latest 50.
describe("loadInbox", () => {
  it("counts unread notices exactly, even when they are older than the latest 50 rows", async () => {
    stub.client = createSupabaseStub({ rows: rows([48, 49]), unread: 7 });
    const inbox = await loadInbox();
    expect(inbox.items).toHaveLength(50);
    expect(inbox.unreadCount).toBe(7);
  });

  it("answers the same number the nav badge reads, because both run the exact count", async () => {
    stub.client = createSupabaseStub({ rows: rows([0, 1, 2]), unread: 9 });
    const [inbox, badge] = await Promise.all([loadInbox(), loadUnreadCount()]);
    expect(inbox.unreadCount).toBe(badge);
  });

  it("falls back to the fetched rows when the exact count fails", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      stub.client = createSupabaseStub({ rows: rows([0, 1], 2), unreadError: { message: "count failed" } });
      const inbox = await loadInbox();
      expect(inbox.unreadCount).toBe(2);
      expect(await loadUnreadCount()).toBeNull();
    } finally {
      stub.client = undefined;
      consoleError.mockRestore();
    }
  });
});
