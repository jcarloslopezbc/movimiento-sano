import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { createSupabaseNotificationCronSource } from "./supabase-notification-cron-source";

// Chainable stand-in for the service-role client: it records the columns each table read asks
// for and answers with fixed rows, so a query naming a column the schema does not have fails here.
function fakeSupabase(tables: Record<string, unknown[]>) {
  const selects: { table: string; columns: string }[] = [];
  const from = (table: string) => {
    const api = {
      select(columns: string) {
        selects.push({ table, columns });
        return api;
      },
      eq: () => api,
      in: () => api,
      order: () => api,
      gte: () => api,
      lt: () => api,
      then: (resolve: (value: unknown) => unknown) =>
        resolve({ data: tables[table] ?? [], error: null }),
    };
    return api;
  };
  return { client: { from } as never, selects };
}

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
