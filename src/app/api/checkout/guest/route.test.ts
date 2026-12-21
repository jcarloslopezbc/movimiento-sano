import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  forward: new Map<string, string>(),
  gateway: { createGuestCheckoutSession: vi.fn(async ({ email }: { email: string }) => ({ url: `https://pay.example/${email}` })) },
  catalog: { findLaunchOffer: vi.fn(async (plan: string) => (plan === "block" ? mocks.OFFER : null)) },
  OFFER: { id: "offer-1", programId: "program-1", title: "Un bloque", priceMxn: 899, accessMonths: 12, isActive: true },
}));

vi.mock("next/server", () => ({ connection: vi.fn(async () => {}) }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => ({ get: (name: string) => mocks.forward.get(name) ?? null })) }));
vi.mock("@/shared/infrastructure/supabase/service", () => ({ createServiceSupabase: vi.fn(() => ({})) }));
vi.mock("@/features/enrollment/infrastructure/stripe-payment-gateway", () => ({
  readStripeEnv: vi.fn(() => ({ secretKey: "sk_test_x", webhookSecret: null, appUrl: "https://app.example", landingUrl: "https://www.lauravizcaya.com" })),
  createStripePaymentGateway: vi.fn(() => mocks.gateway),
  CHECKOUT_SOURCE: "guia-anual",
}));
vi.mock("@/features/enrollment/infrastructure/supabase-guest-offer-catalog", () => ({
  LAUNCH_PROGRAM_SLUG: "sistema-fuerza-progresiva",
  createSupabaseGuestOfferCatalog: vi.fn(() => mocks.catalog),
}));

const { POST } = await import("./route");

function post(body: string, headers: Record<string, string> = {}) {
  return POST(new Request("https://app.example/api/checkout/guest", { method: "POST", body, headers }));
}

const form = (fields: Record<string, string>) => new URLSearchParams(fields).toString();

describe("POST /api/checkout/guest", () => {
  it("answers a form post with a 303 redirect to Stripe, pricing from the stored offer", async () => {
    const response = await post(form({ email: "ANA@Correo.com ", plan: "block" }), { "content-type": "application/x-www-form-urlencoded" });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://pay.example/ana@correo.com");
    expect(mocks.gateway.createGuestCheckoutSession).toHaveBeenCalledWith({
      email: "ana@correo.com",
      offer: mocks.OFFER,
      successUrl: "https://www.lauravizcaya.com/lanzamiento/gracias",
      cancelUrl: "https://www.lauravizcaya.com/lanzamiento?pago=cancelado",
    });
  });

  it("opens the checkout without an email when the form sends none (T6: Stripe collects it)", async () => {
    mocks.gateway.createGuestCheckoutSession.mockClear();
    const response = await post(form({ plan: "block" }), { "content-type": "application/x-www-form-urlencoded" });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://pay.example/null");
    expect(mocks.gateway.createGuestCheckoutSession).toHaveBeenCalledWith({
      email: null,
      offer: mocks.OFFER,
      successUrl: "https://www.lauravizcaya.com/lanzamiento/gracias",
      cancelUrl: "https://www.lauravizcaya.com/lanzamiento?pago=cancelado",
    });
  });

  it("answers a JSON client with the checkout URL", async () => {
    const response = await post(JSON.stringify({ email: "ana@correo.com", plan: "block" }), {
      "content-type": "application/json",
      accept: "application/json",
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ url: "https://pay.example/ana@correo.com" });
    const noEmail = await post(JSON.stringify({ plan: "block" }), { "content-type": "application/json", accept: "application/json" });
    expect(noEmail.status).toBe(200);
    expect(await noEmail.json()).toEqual({ url: "https://pay.example/null" });
  });

  it("sends a form validation error back to the landing with a short code", async () => {
    const response = await post(form({ email: "ana", plan: "block" }), { "content-type": "application/x-www-form-urlencoded" });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://www.lauravizcaya.com/lanzamiento?error=correo");
  });

  it("answers a JSON client with a 4xx and the error code", async () => {
    const invalidEmail = await post(JSON.stringify({ email: "ana", plan: "block" }), { "content-type": "application/json", accept: "application/json" });
    expect(invalidEmail.status).toBe(400);
    expect(await invalidEmail.json()).toEqual({ error: "correo" });
    const invalidPlan = await post(JSON.stringify({ email: "ana@correo.com", plan: "todo" }), { "content-type": "application/json", accept: "application/json" });
    expect(invalidPlan.status).toBe(400);
    expect(await invalidPlan.json()).toEqual({ error: "plan" });
  });

  it("answers not_on_sale with no_disponible, without opening a checkout", async () => {
    mocks.gateway.createGuestCheckoutSession.mockClear();
    const response = await post(form({ email: "ana@correo.com", plan: "full" }), { "content-type": "application/x-www-form-urlencoded" });
    expect(response.headers.get("location")).toBe("https://www.lauravizcaya.com/lanzamiento?error=no_disponible");
    expect(mocks.gateway.createGuestCheckoutSession).not.toHaveBeenCalled();
  });

  it("limits the checkouts per visitor IP, and answers the rate limit like a validation error", async () => {
    mocks.forward.set("x-forwarded-for", "203.0.113.90");
    mocks.gateway.createGuestCheckoutSession.mockClear();
    const headers = { "content-type": "application/x-www-form-urlencoded", "x-forwarded-for": "203.0.113.90" };
    let last: Response | null = null;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      last = await post(form({ email: `p${attempt}@correo.com`, plan: "block" }), headers);
    }
    expect(last!.status).toBe(303);
    expect(last!.headers.get("location")).toBe("https://www.lauravizcaya.com/lanzamiento?error=intentos");
    expect(mocks.gateway.createGuestCheckoutSession.mock.calls.length).toBeLessThan(20);
  });

  it("limits per IP, not per server: another visitor keeps checking out", async () => {
    mocks.forward.set("x-forwarded-for", "203.0.113.91");
    const response = await post(form({ email: "otra@correo.com", plan: "block" }), { "content-type": "application/x-www-form-urlencoded" });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://pay.example/otra@correo.com");
  });

  it("keys the limit on the landing proxy's X-Client-IP when the request came through a listed proxy", async () => {
    process.env.LANDING_PROXY_IPS = "10.0.0.2";
    try {
      const proxy = "203.0.113.200, 10.0.0.2";
      mocks.forward.set("x-forwarded-for", proxy);
      const send = (attempt: number) =>
        post(form({ email: `c${attempt}@correo.com`, plan: "block" }), { "content-type": "application/x-www-form-urlencoded" });
      mocks.forward.set("x-client-ip", "198.51.100.1");
      let last: Response | null = null;
      for (let attempt = 0; attempt < 11; attempt += 1) last = await send(attempt);
      expect(last!.headers.get("location")).toBe("https://www.lauravizcaya.com/lanzamiento?error=intentos");
      mocks.forward.set("x-client-ip", "198.51.100.2");
      const other = await send(0);
      expect(other.headers.get("location")).toBe("https://pay.example/c0@correo.com");
    } finally {
      delete process.env.LANDING_PROXY_IPS;
    }
  });

  it("ignores a caller-supplied X-Client-IP when the request did not come through the landing proxy", async () => {
    delete process.env.LANDING_PROXY_IPS;
    mocks.forward.set("x-forwarded-for", "203.0.113.92");
    let last: Response | null = null;
    for (let attempt = 0; attempt < 11; attempt += 1) {
      mocks.forward.set("x-client-ip", `198.51.100.${attempt + 50}`);
      last = await post(form({ email: `s${attempt}@correo.com`, plan: "block" }), { "content-type": "application/x-www-form-urlencoded" });
    }
    expect(last!.headers.get("location")).toBe("https://www.lauravizcaya.com/lanzamiento?error=intentos");
  });
});
