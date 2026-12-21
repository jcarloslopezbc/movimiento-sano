import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { createResendGuestPurchaseMailer } = await import("./resend-guest-purchase-mailer");

const ENV = { apiKey: "re_x", from: "Movimiento Sano <pagos@mail.lauravizcaya.com>" };

type FetchCall = [input: string, init: RequestInit];

function sent(response: { ok: boolean; status?: number; text?: string }) {
  const fetcher = vi.fn(async () => new Response(JSON.stringify({ id: "m1" }), { status: response.ok ? 200 : (response.status ?? 500) }));
  return { fetcher, mailer: createResendGuestPurchaseMailer(ENV, "https://app.example/registro", fetcher as unknown as typeof fetch) };
}

describe("createResendGuestPurchaseMailer", () => {
  it("sends the Spanish steps of the purchase with the idempotency key of the session", async () => {
    const { fetcher, mailer } = sent({ ok: true });
    await mailer.sendPurchaseSteps({
      to: "ana@correo.com",
      sessionId: "cs_guest_1",
      offerTitle: "Un bloque",
      programTitle: "Sistema de Fuerza Progresiva",
      amountMxn: 899,
      startsOn: "2027-01-15",
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = vi.mocked(fetcher).mock.calls[0] as unknown as FetchCall;
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer re_x");
    expect(headers["Idempotency-Key"]).toBe("guest-purchase/cs_guest_1");
    const body = JSON.parse(init.body as string);
    expect(body.from).toBe(ENV.from);
    expect(body.to).toEqual(["ana@correo.com"]);
    expect(body.subject).toContain("Sistema de Fuerza Progresiva");
    expect(body.text).toContain("¡Gracias por tu compra!");
    expect(body.text).toContain("$899");
    expect(body.text).toContain("Un bloque (Sistema de Fuerza Progresiva)");
    expect(body.text).toMatch(/Tu acceso empieza el .*15 de enero de 2027\./);
    expect(body.text).toContain("1. Crea tu cuenta en https://app.example/registro con este mismo correo (ana@correo.com)");
    expect(body.text).toContain("Instalar app");
    expect(body.text).toContain("Agregar a pantalla de inicio");
    expect(body.text).toContain("3. Entra a la app iniciando sesión con el mismo correo.");
    expect(body.html).toContain("<p>");
  });

  it("names the offer when there is no program title, and sends no start date without one", async () => {
    const { fetcher, mailer } = sent({ ok: true });
    await mailer.sendPurchaseSteps({
      to: "ana@correo.com",
      sessionId: "cs_2",
      offerTitle: "Un bloque",
      programTitle: null,
      amountMxn: 5100,
    });
    const body = JSON.parse((vi.mocked(fetcher).mock.calls[0] as unknown as FetchCall)[1].body as string);
    expect(body.subject).toContain("Un bloque");
    expect(body.text).toContain("Un bloque.");
    expect(body.text).not.toContain("Tu acceso empieza");
  });

  it("throws when Resend refuses the email, so the caller can log the failure", async () => {
    const fetcher = vi.fn(async () => new Response("no", { status: 402 }));
    const mailer = createResendGuestPurchaseMailer(ENV, "https://app.example/registro", fetcher as unknown as typeof fetch);
    await expect(
      mailer.sendPurchaseSteps({ to: "a@b.co", sessionId: "cs_3", offerTitle: "Un bloque", programTitle: null, amountMxn: 899 }),
    ).rejects.toThrow(/402/);
  });
});
