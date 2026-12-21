import { describe, expect, it, vi } from "vitest";

import { pendingTransferStartNote } from "@/features/enrollment/domain/storefront";
import { accessToday } from "@/features/workout-session/domain/today";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  payment: {
    provider_session_id: "MS-ABCD1234",
    amount_mxn: "899.00",
    status: "pending",
    program_id: "program-1",
    program_offers: { title: "Un bloque" },
  } as Record<string, unknown> | null,
  settings: { transfer_enabled: true, clabe: "012180001234567891", bank: "BBVA", recipient: "Movimiento Sano" } as Record<string, unknown> | null,
  program: { access_from: "2027-01-15" } as Record<string, unknown> | null,
}));

vi.mock("next/server", () => ({ connection: vi.fn(async () => {}) }));
vi.mock("@/shared/infrastructure/supabase/service", () => ({
  createServiceSupabase: vi.fn(() => ({
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "eq"]) chain[method] = () => chain;
      chain.maybeSingle = async () => ({
        data: table === "payments" ? mocks.payment : table === "payment_settings" ? mocks.settings : mocks.program,
        error: null,
      });
      return chain;
    },
  })),
}));

const { GET } = await import("./route");

const day = (offset: number) => new Date(Date.parse(`${accessToday()}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);

function get(reference: string | null) {
  const url = new URL("https://app.example/api/checkout/guest-transfer");
  if (reference !== null) url.searchParams.set("reference", reference);
  return GET(new Request(url, { method: "GET" }));
}

describe("GET /api/checkout/guest-transfer", () => {
  it("answers the bank details, the amount, the plan title, the status and the start note while access is ahead", async () => {
    mocks.program = { access_from: day(1) };
    const response = await get("MS-ABCD1234");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      reference: "MS-ABCD1234",
      amountMxn: 899,
      planName: "Un bloque",
      clabe: "012180001234567891",
      bank: "BBVA",
      recipient: "Movimiento Sano",
      status: "pending",
      startNote: pendingTransferStartNote(day(1)),
    });
  });

  it("answers a null start note when access is not ahead", async () => {
    mocks.program = { access_from: day(-1) };
    const response = await get("MS-ABCD1234");
    expect((await response.json()).startNote).toBeNull();
  });

  it("carries no buyer email or other PII", async () => {
    const response = await get("MS-ABCD1234");
    const body = (await response.json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["amountMxn", "bank", "clabe", "planName", "recipient", "reference", "startNote", "status"]);
  });

  it("answers 404 to an unknown reference, whatever its shape", async () => {
    mocks.payment = null;
    try {
      for (const reference of ["MS-ABCD1234", "otra", "MS-12345", "cs_123"]) {
        expect((await get(reference)).status).toBe(404);
      }
    } finally {
      mocks.payment = { provider_session_id: "MS-ABCD1234", amount_mxn: "899.00", status: "pending", program_id: "program-1", program_offers: { title: "Un bloque" } };
    }
  });

  it("answers 503 while the transfer details are unavailable", async () => {
    mocks.settings = null;
    try {
      expect((await get("MS-ABCD1234")).status).toBe(503);
      mocks.settings = { transfer_enabled: false, clabe: null, bank: null, recipient: null };
      expect((await get("MS-ABCD1234")).status).toBe(503);
    } finally {
      mocks.settings = { transfer_enabled: true, clabe: "012180001234567891", bank: "BBVA", recipient: "Movimiento Sano" };
    }
  });
});
