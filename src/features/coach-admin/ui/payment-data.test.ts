import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/features/profiles/ui/require-staff", () => ({ requireStaff: vi.fn(async () => {}) }));
vi.mock("@/shared/infrastructure/supabase/server", () => ({ createServerSupabase: vi.fn(async () => ({})) }));

const { toPaymentRow } = await import("./payment-data");

const BASE = {
  id: "payment-1",
  provider: "transfer" as const,
  provider_session_id: "MS-ABCD1234",
  status: "pending" as const,
  amount_mxn: 899,
  created_at: "2026-12-21T10:00:00Z",
  programs: { title: "Sistema de Fuerza Progresiva" },
  program_offers: { title: "Un bloque" },
};

describe("toPaymentRow", () => {
  it("shows the account email of a signed-in buyer", () => {
    const row = toPaymentRow({ ...BASE, user_id: "user-1", email: null }, new Map([["user-1", "ana@correo.com"]]));
    expect(row.student).toBe("ana@correo.com");
  });

  it("falls back to the user id when the lookup has no email for her", () => {
    const row = toPaymentRow({ ...BASE, user_id: "user-1", email: null }, new Map());
    expect(row.student).toBe("user-1");
  });

  it("shows the guest email with a no-account label for a payment without a user (T6)", () => {
    const row = toPaymentRow({ ...BASE, user_id: null, email: "ana@correo.com" }, new Map());
    expect(row.student).toBe("ana@correo.com (Invitada sin cuenta)");
  });

  it("keeps the deleted-account label when a userless payment has no email either", () => {
    const row = toPaymentRow({ ...BASE, user_id: null, email: null }, new Map());
    expect(row.student).toBe("Cuenta borrada");
  });
});
