import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { createResendTransferMailer, readResendEnv } = await import("./resend-transfer-mailer");

const instructions = {
  to: "alumna@example.com",
  reference: "MS-ABCD1234",
  amountMxn: 1999.9,
  account: { clabe: "012180001234567891", bank: "BBVA", recipient: "Movimiento Sano" },
};

describe("createResendTransferMailer", () => {
  it("sends one email per reference with the account, the amount and the reference", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ id: "email-1" }), { status: 200 }));
    const mailer = createResendTransferMailer({ apiKey: "re_test", from: "Movimiento Sano <pagos@mail.example.com>" }, fetcher);

    await mailer.sendTransferInstructions(instructions);

    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    const headers = new Headers(init.headers);
    expect(headers.get("authorization")).toBe("Bearer re_test");
    expect(headers.get("idempotency-key")).toBe("transfer-instructions/MS-ABCD1234");
    const body = JSON.parse(String(init.body));
    expect(body.from).toBe("Movimiento Sano <pagos@mail.example.com>");
    expect(body.to).toEqual(["alumna@example.com"]);
    expect(body.subject).toContain("MS-ABCD1234");
    for (const part of ["012180001234567891", "BBVA", "Movimiento Sano", "MS-ABCD1234", "$1,999.90"]) {
      expect(body.html).toContain(part);
      expect(body.text).toContain(part);
    }
  });

  // odd/tasks/e27-strength-launch.md S4: a pre-sale purchase does not open on confirmation.
  it("says when the program starts when the purchase is a pre-sale, instead of promising access on confirmation", async () => {
    const fetcher = vi.fn(async () => new Response("{}", { status: 200 }));
    const mailer = createResendTransferMailer({ apiKey: "re_test", from: "x@mail.example.com" }, fetcher);
    await mailer.sendTransferInstructions({ ...instructions, startsOn: "2027-01-15" });
    const body = JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(body.text).toContain("Tu programa empieza el viernes 15 de enero de 2027, o el día que confirmemos tu transferencia si es después.");
    expect(body.text).not.toContain("Tu acceso se abre cuando confirmemos");
  });

  it("throws when Resend refuses the email", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ message: "domain not verified" }), { status: 403 }));
    const mailer = createResendTransferMailer({ apiKey: "re_test", from: "x@mail.example.com" }, fetcher);
    await expect(mailer.sendTransferInstructions(instructions)).rejects.toThrow(/403/);
  });

  it("escapes the account details in the HTML", async () => {
    const fetcher = vi.fn(async () => new Response("{}", { status: 200 }));
    const mailer = createResendTransferMailer({ apiKey: "re_test", from: "x@mail.example.com" }, fetcher);
    await mailer.sendTransferInstructions({ ...instructions, account: { ...instructions.account, recipient: "<b>A & B</b>" } });
    const body = JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(body.html).toContain("&lt;b&gt;A &amp; B&lt;/b&gt;");
  });
});

describe("readResendEnv", () => {
  it("is null without an API key, and defaults the sender", () => {
    expect(readResendEnv({})).toBeNull();
    expect(readResendEnv({ RESEND_API_KEY: " re_x " })).toEqual({ apiKey: "re_x", from: "Movimiento Sano <pagos@mail.lauravizcaya.com>" });
    expect(readResendEnv({ RESEND_API_KEY: "re_x", TRANSFER_EMAIL_FROM: "Otro <otro@mail.example.com>" })).toEqual({
      apiKey: "re_x",
      from: "Otro <otro@mail.example.com>",
    });
  });
});
