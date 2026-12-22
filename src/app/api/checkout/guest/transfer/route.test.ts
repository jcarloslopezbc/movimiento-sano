import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  sendStaffNotification: vi.fn(async () => {}),
  forward: new Map<string, string>(),
  catalog: { findLaunchOffer: vi.fn(async (plan: string) => (plan === "block" ? mocks.OFFER : null)) },
  mailer: { sendTransferInstructions: vi.fn<(instructions: { to: string; reference: string; amountMxn: number; account: unknown; instructionsUrl: string; startsOn?: string }) => Promise<void>>(async () => {}) },
  OFFER: { id: "offer-1", programId: "program-1", title: "Un bloque", priceMxn: 899, accessMonths: 12, isActive: true },
  program: { access_from: "2027-01-15" as string | null },
  rpc: vi.fn(async () => ({
    data: { id: "pay-g1", provider_session_id: "MS-ABCD1234", amount_mxn: "899.00", status: "pending", program_id: "program-1", email: "ana@correo.com" },
    error: null,
  })),
  settings: { transfer_enabled: true, clabe: "012180001234567891", bank: "BBVA", recipient: "Movimiento Sano" },
}));

vi.mock("next/server", () => ({ connection: vi.fn(async () => {}) }));
vi.mock("@/features/notifications/infrastructure/server-notifications", () => ({
  sendNotification: vi.fn(async () => {}),
  sendStaffNotification: mocks.sendStaffNotification,
}));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => ({ get: (name: string) => mocks.forward.get(name) ?? null })) }));
vi.mock("@/shared/infrastructure/supabase/service", () => ({
  createServiceSupabase: vi.fn(() => ({
    rpc: mocks.rpc,
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "eq"]) chain[method] = () => chain;
      chain.maybeSingle = async () => ({ data: table === "payment_settings" ? mocks.settings : table === "programs" ? mocks.program : null, error: null });
      return chain;
    },
  })),
}));
vi.mock("@/features/enrollment/infrastructure/supabase-guest-offer-catalog", () => ({
  LAUNCH_PROGRAM_SLUG: "sistema-fuerza-progresiva",
  createSupabaseGuestOfferCatalog: vi.fn(() => mocks.catalog),
}));
vi.mock("@/features/enrollment/infrastructure/stripe-payment-gateway", () => ({
  readLandingUrl: vi.fn(() => "https://www.lauravizcaya.com"),
  DEFAULT_LANDING_URL: "https://www.lauravizcaya.com",
}));
vi.mock("@/features/enrollment/infrastructure/resend-transfer-mailer", () => ({
  readResendEnv: vi.fn(() => ({ apiKey: "re_x", from: "Movimiento Sano <pagos@mail.lauravizcaya.com>" })),
}));
vi.mock("@/features/enrollment/infrastructure/resend-guest-transfer-mailer", () => ({
  createResendGuestTransferMailer: vi.fn(() => mocks.mailer),
}));

const { POST } = await import("./route");

function post(body: string, headers: Record<string, string> = {}) {
  return POST(new Request("https://app.example/api/checkout/guest/transfer", { method: "POST", body, headers }));
}

const form = (fields: Record<string, string>) => new URLSearchParams(fields).toString();

describe("POST /api/checkout/guest/transfer", () => {
  it("records the pending guest transfer and answers a form post with a 303 to the landing instructions page", async () => {
    const response = await post(form({ email: " ANA@Correo.com ", plan: "block" }), { "content-type": "application/x-www-form-urlencoded" });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://www.lauravizcaya.com/lanzamiento/transferencia?ref=MS-ABCD1234");
    expect(mocks.catalog.findLaunchOffer).toHaveBeenCalledWith("block");
    expect(mocks.rpc).toHaveBeenCalledWith("request_guest_transfer", {
      p_offer: "offer-1",
      p_email: "ana@correo.com",
    });
  });

  it("answers a JSON client with the reference", async () => {
    const response = await post(JSON.stringify({ email: "ana@correo.com", plan: "block" }), { "content-type": "application/json", accept: "application/json" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ reference: "MS-ABCD1234" });
  });

  it("emails her the bank details, the start note while access is ahead, the landing page and the account step", async () => {
    await post(form({ email: "ana@correo.com", plan: "block" }), { "content-type": "application/x-www-form-urlencoded" });
    expect(mocks.mailer.sendTransferInstructions).toHaveBeenCalledWith({
      to: "ana@correo.com",
      reference: "MS-ABCD1234",
      amountMxn: 899,
      account: { clabe: "012180001234567891", bank: "BBVA", recipient: "Movimiento Sano" },
      instructionsUrl: "https://www.lauravizcaya.com/lanzamiento/transferencia?ref=MS-ABCD1234",
      startsOn: "2027-01-15",
    });
  });

  it("emails without a start date when access is not ahead", async () => {
    mocks.program.access_from = "2026-01-15";
    try {
      await post(JSON.stringify({ email: "ana@correo.com", plan: "block" }), { "content-type": "application/json", accept: "application/json" });
      const email = vi.mocked(mocks.mailer.sendTransferInstructions).mock.calls.at(-1)![0] as { startsOn?: string };      expect(email.startsOn).toBeUndefined();
    } finally {
      mocks.program.access_from = "2027-01-15";
    }
  });

  it("still records the transfer when the email cannot be sent, and never fails the response for it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.mailer.sendTransferInstructions.mockRejectedValueOnce(new Error("resend down"));
    const response = await post(JSON.stringify({ email: "ana@correo.com", plan: "block" }), { "content-type": "application/json", accept: "application/json" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ reference: "MS-ABCD1234" });
  });

  it("notifies staff of the pending transfer once the payment row is recorded", async () => {
    mocks.sendStaffNotification.mockClear();
    await post(JSON.stringify({ email: "ana@correo.com", plan: "block" }), { "content-type": "application/json", accept: "application/json" });
    expect(mocks.sendStaffNotification).toHaveBeenCalledTimes(1);
    expect(mocks.sendStaffNotification).toHaveBeenCalledWith({
      kind: "staff.transfer_pending",
      data: { reference: "MS-ABCD1234", amount: "$899.00", email: "ana@correo.com" },
      dedupKey: "transfer-pending:pay-g1",
    });
  });

  it("does not notify staff when the transfer request was refused", async () => {
    mocks.sendStaffNotification.mockClear();
    mocks.rpc.mockRejectedValueOnce(Object.assign(new Error("transfers are disabled"), { code: "55000" }));
    await post(form({ email: "ana@correo.com", plan: "block" }), { "content-type": "application/x-www-form-urlencoded" });
    expect(mocks.sendStaffNotification).not.toHaveBeenCalled();
  });

  it("sends a form validation error back to the landing with a short code", async () => {
    const badEmail = await post(form({ email: "ana", plan: "block" }), { "content-type": "application/x-www-form-urlencoded" });
    expect(badEmail.status).toBe(303);
    expect(badEmail.headers.get("location")).toBe("https://www.lauravizcaya.com/lanzamiento?error=correo");
    expect(mocks.rpc).not.toHaveBeenCalled();
    const noEmail = await post(form({ plan: "block" }), { "content-type": "application/x-www-form-urlencoded" });
    expect(noEmail.headers.get("location")).toBe("https://www.lauravizcaya.com/lanzamiento?error=correo");
    const badPlan = await post(form({ email: "ana@correo.com", plan: "todo" }), { "content-type": "application/x-www-form-urlencoded" });
    expect(badPlan.headers.get("location")).toBe("https://www.lauravizcaya.com/lanzamiento?error=plan");
  });

  it("answers a JSON client with a 4xx and the error code", async () => {
    const invalidEmail = await post(JSON.stringify({ email: "ana", plan: "block" }), { "content-type": "application/json", accept: "application/json" });
    expect(invalidEmail.status).toBe(400);
    expect(await invalidEmail.json()).toEqual({ error: "correo" });
    const invalidPlan = await post(JSON.stringify({ email: "ana@correo.com", plan: "todo" }), { "content-type": "application/json", accept: "application/json" });
    expect(invalidPlan.status).toBe(400);
    expect(await invalidPlan.json()).toEqual({ error: "plan" });
  });

  it("answers no_disponible when the offer is not on sale", async () => {
    const response = await post(form({ email: "ana@correo.com", plan: "full" }), { "content-type": "application/x-www-form-urlencoded" });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://www.lauravizcaya.com/lanzamiento?error=no_disponible");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("answers no_disponible when the database refuses the transfer, like transfers disabled", async () => {
    mocks.rpc.mockRejectedValueOnce(Object.assign(new Error("transfers are disabled"), { code: "55000" }));
    const formPost = await post(form({ email: "ana@correo.com", plan: "block" }), { "content-type": "application/x-www-form-urlencoded" });
    expect(formPost.headers.get("location")).toBe("https://www.lauravizcaya.com/lanzamiento?error=no_disponible");
  });

  it("limits the requests per visitor IP, and answers the rate limit like a validation error", async () => {
    mocks.forward.set("x-forwarded-for", "203.0.113.90");
    mocks.rpc.mockClear();
    const headers = { "content-type": "application/x-www-form-urlencoded", "x-forwarded-for": "203.0.113.90" };
    let last: Response | null = null;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      last = await post(form({ email: `p${attempt}@correo.com`, plan: "block" }), headers);
    }
    expect(last!.status).toBe(303);
    expect(last!.headers.get("location")).toBe("https://www.lauravizcaya.com/lanzamiento?error=intentos");
    expect(mocks.rpc.mock.calls.length).toBeLessThan(20);
  });

  it("limits per IP, not per server: another visitor keeps requesting", async () => {
    mocks.forward.set("x-forwarded-for", "203.0.113.91");
    const response = await post(form({ email: "otra@correo.com", plan: "block" }), { "content-type": "application/x-www-form-urlencoded" });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://www.lauravizcaya.com/lanzamiento/transferencia?ref=MS-ABCD1234");
  });

  it("keys the limit on the landing proxy's X-Client-IP when the request came through a listed proxy", async () => {
    process.env.LANDING_PROXY_IPS = "10.0.0.3";
    try {
      const proxy = "203.0.113.200, 10.0.0.3";
      mocks.forward.set("x-forwarded-for", proxy);
      const send = (attempt: number) =>
        post(form({ email: `t${attempt}@correo.com`, plan: "block" }), { "content-type": "application/x-www-form-urlencoded" });
      mocks.forward.set("x-client-ip", "198.51.100.11");
      let last: Response | null = null;
      for (let attempt = 0; attempt < 11; attempt += 1) last = await send(attempt);
      expect(last!.headers.get("location")).toBe("https://www.lauravizcaya.com/lanzamiento?error=intentos");
      mocks.forward.set("x-client-ip", "198.51.100.12");
      const other = await send(0);
      expect(other.headers.get("location")).toBe("https://www.lauravizcaya.com/lanzamiento/transferencia?ref=MS-ABCD1234");
    } finally {
      delete process.env.LANDING_PROXY_IPS;
    }
  });

  it("ignores a caller-supplied X-Client-IP when the request did not come through the landing proxy", async () => {
    delete process.env.LANDING_PROXY_IPS;
    mocks.forward.set("x-forwarded-for", "203.0.113.93");
    let last: Response | null = null;
    for (let attempt = 0; attempt < 11; attempt += 1) {
      mocks.forward.set("x-client-ip", `198.51.100.${attempt + 70}`);
      last = await post(form({ email: `u${attempt}@correo.com`, plan: "block" }), { "content-type": "application/x-www-form-urlencoded" });
    }
    expect(last!.headers.get("location")).toBe("https://www.lauravizcaya.com/lanzamiento?error=intentos");
  });
});
