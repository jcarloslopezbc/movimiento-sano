import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { createResendGuestTransferMailer } = await import("./resend-guest-transfer-mailer");

const ENV = { apiKey: "re_test", from: "Movimiento Sano <pagos@mail.lauravizcaya.com>" };
const ACCOUNT = { clabe: "012180001234567891", bank: "BBVA", recipient: "Movimiento Sano" };

describe("createResendGuestTransferMailer", () => {
  it("emails the bank details with the reference for the concept, the landing page and the account step", async () => {
    const fetcher = vi.fn(async () => new Response("{}", { status: 200 }));
    const mailer = createResendGuestTransferMailer(ENV, fetcher);
    await mailer.sendTransferInstructions({
      to: "ana@correo.com",
      reference: "MS-ABCD1234",
      amountMxn: 899,
      account: ACCOUNT,
      instructionsUrl: "https://www.lauravizcaya.com/lanzamiento/transferencia?ref=MS-ABCD1234",
    });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.headers).toMatchObject({ "Idempotency-Key": "guest-transfer-instructions/MS-ABCD1234", Authorization: `Bearer re_test` });
    const payload = JSON.parse(String(init.body)) as { from: string; to: string[]; subject: string; text: string };
    expect(payload.from).toBe(ENV.from);
    expect(payload.to).toEqual(["ana@correo.com"]);
    expect(payload.subject).toBe("Datos para tu transferencia (MS-ABCD1234)");
    expect(payload.text).toContain(`Para completar tu compra transfiere $899.00 a esta cuenta:`);
    expect(payload.text).toContain(`CLABE: ${ACCOUNT.clabe}`);
    expect(payload.text).toContain(`Banco: ${ACCOUNT.bank}`);
    expect(payload.text).toContain(`Destinatario: ${ACCOUNT.recipient}`);
    expect(payload.text).toContain("Concepto: MS-ABCD1234");
    expect(payload.text).toContain("Tu acceso se abre cuando confirmemos tu transferencia.");
    expect(payload.text).toContain("https://www.lauravizcaya.com/lanzamiento/transferencia?ref=MS-ABCD1234");
    expect(payload.text).toContain("crea tu cuenta en la app con este mismo correo");
  });

  it("adds the app's pending-transfer start note while the program access is ahead", async () => {
    const fetcher = vi.fn(async () => new Response("{}", { status: 200 }));
    const mailer = createResendGuestTransferMailer(ENV, fetcher);
    await mailer.sendTransferInstructions({
      to: "ana@correo.com",
      reference: "MS-ABCD1234",
      amountMxn: 899,
      account: ACCOUNT,
      instructionsUrl: "https://www.lauravizcaya.com/lanzamiento/transferencia?ref=MS-ABCD1234",
      startsOn: "2027-01-15",
    });
    const payload = JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body)) as { text: string };
    expect(payload.text).toContain("Tu programa empieza el viernes 15 de enero de 2027, o el día que confirmemos tu transferencia si es después.");
  });

  it("throws when Resend refuses the email, so the caller logs it without failing the response", async () => {
    const fetcher = vi.fn(async () => new Response("no", { status: 422 }));
    const mailer = createResendGuestTransferMailer(ENV, fetcher);
    await expect(
      mailer.sendTransferInstructions({
        to: "ana@correo.com",
        reference: "MS-ABCD1234",
        amountMxn: 899,
        account: ACCOUNT,
        instructionsUrl: "https://www.lauravizcaya.com/lanzamiento/transferencia?ref=MS-ABCD1234",
      }),
    ).rejects.toThrow(/Resend refused the guest transfer email/);
  });
});
