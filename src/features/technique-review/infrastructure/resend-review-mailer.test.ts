import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { createResendReviewMailer, readReviewMailEnv } = await import("./resend-review-mailer");

describe("readReviewMailEnv", () => {
  it("needs the Resend key and the app URL", () => {
    expect(readReviewMailEnv({})).toBeNull();
    expect(readReviewMailEnv({ RESEND_API_KEY: "re_x" })).toBeNull();
    expect(readReviewMailEnv({ RESEND_API_KEY: "re_x", APP_URL: "https://app.example/" })).toEqual({
      apiKey: "re_x",
      from: "Movimiento Sano <revisiones@mail.lauravizcaya.com>",
      appUrl: "https://app.example",
    });
  });
});

describe("createResendReviewMailer", () => {
  it("tells the student her answer is ready with a link, once per review", async () => {
    const fetcher = vi.fn(async () => new Response("{}", { status: 200 }));
    const mailer = createResendReviewMailer({ apiKey: "re_x", from: "MS <r@x.com>", appUrl: "https://app.example" }, fetcher);
    await mailer.sendAnswerReady({ to: "ana@correo.com", reviewId: "r1", exercise: "Remo <con> barra" });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toBe("review-answer/r1");
    const body = JSON.parse(String(init.body));
    expect(body.to).toEqual(["ana@correo.com"]);
    expect(body.subject).toBe("Tu revisión de técnica está lista");
    expect(body.text).toContain("https://app.example/app/revisiones");
    expect(body.html).toContain("Remo &lt;con&gt; barra");
  });

  it("throws when Resend refuses the email", async () => {
    const fetcher = vi.fn(async () => new Response("bad", { status: 422 }));
    const mailer = createResendReviewMailer({ apiKey: "re_x", from: "f", appUrl: "https://app.example" }, fetcher);
    await expect(mailer.sendAnswerReady({ to: "a@b.co", reviewId: "r1", exercise: "Remo" })).rejects.toThrow();
  });
});
