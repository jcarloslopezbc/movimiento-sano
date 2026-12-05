import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { createResendAlertDigestMailer, readAlertDigestMailEnv } = await import("./resend-alert-digest-mailer");

const alerts = [
  { id: "a1", kind: "pain_reported" as const, student: "Ana <script>", payload: {}, created_at: "2026-12-04T05:00:00.000Z" },
  { id: "a2", kind: "inactive" as const, student: "Bea", payload: { days: 12 }, created_at: "2026-12-04T13:00:00.000Z" },
  { id: "a3", kind: "high_fatigue_streak" as const, student: "Cata", payload: { weeks: 2, threshold: 8 }, created_at: "2026-12-04T13:10:00.000Z" },
];

describe("createResendAlertDigestMailer", () => {
  it("sends one email to all recipients, with an idempotency key per digest and es-MX copy", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ id: "email-1" }), { status: 200 }));
    const mailer = createResendAlertDigestMailer({ apiKey: "re_test", from: "Movimiento Sano <alertas@mail.example.com>", appUrl: "https://app.example.com" }, fetcher);

    await mailer.send({ to: ["coach@example.com", "admin@example.com"], alerts, digestKey: "2026-12-04T13:30:00.000Z" });

    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    const headers = new Headers(init.headers);
    expect(headers.get("authorization")).toBe("Bearer re_test");
    expect(headers.get("idempotency-key")).toBe("alerts-digest/2026-12-04T13:30:00.000Z");
    const body = JSON.parse(String(init.body));
    expect(body.from).toBe("Movimiento Sano <alertas@mail.example.com>");
    expect(body.to).toEqual(["coach@example.com", "admin@example.com"]);
    expect(body.subject).toBe("3 alertas nuevas de alumnas");
    for (const part of ["Dolor reportado", "Inactividad", "Fatiga alta sostenida", "Bea", "Cata", "https://app.example.com/admin"]) {
      expect(body.html).toContain(part);
      expect(body.text).toContain(part);
    }
    expect(body.html).toContain("Ana &lt;script&gt;");
    expect(body.html).not.toContain("<script>");
  });

  it("uses the singular subject for one alert", async () => {
    const fetcher = vi.fn(async () => new Response("{}", { status: 200 }));
    await createResendAlertDigestMailer({ apiKey: "k", from: "x@mail.example.com", appUrl: null }, fetcher).send({ to: ["a@b.c"], alerts: [alerts[1]!], digestKey: "k1" });
    const body = JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(body.subject).toBe("1 alerta nueva de alumnas");
  });

  it("throws when Resend refuses the email", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ message: "domain not verified" }), { status: 403 }));
    const mailer = createResendAlertDigestMailer({ apiKey: "k", from: "x@mail.example.com", appUrl: null }, fetcher);
    await expect(mailer.send({ to: ["a@b.c"], alerts, digestKey: "k" })).rejects.toThrow(/403/);
  });
});

describe("readAlertDigestMailEnv", () => {
  it("is null without RESEND_API_KEY", () => {
    expect(readAlertDigestMailEnv({})).toBeNull();
  });
  it("reads the key, the optional sender and the app URL", () => {
    expect(readAlertDigestMailEnv({ RESEND_API_KEY: " re_1 ", ALERTS_DIGEST_FROM: "A <a@mail.example.com>", APP_URL: "https://app.example.com/" })).toEqual({
      apiKey: "re_1",
      from: "A <a@mail.example.com>",
      appUrl: "https://app.example.com",
    });
    expect(readAlertDigestMailEnv({ RESEND_API_KEY: "re_1" })?.from).toContain("Movimiento Sano");
  });
});
