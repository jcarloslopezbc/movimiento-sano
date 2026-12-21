import "server-only";

import { formatPrice, pendingTransferStartNote } from "../domain/storefront";
import type { GuestTransferMailer } from "../application/ports";
import type { ResendEnv } from "./resend-transfer-mailer";

// The transfer instructions of a guest purchase on the landing (odd/tasks/app-launch-sale.md T6):
// the same details the app emails her signed-in students (CLABE, bank, recipient, reference for
// the transfer concept, amount and when her access opens), plus the landing instructions page for
// the reference and the step to create the app account with the same email. Same Resend REST
// pattern as the other mailers (no SDK); the idempotency key makes a repeated request within 24 h
// return the first send instead of a duplicate email.
export function createResendGuestTransferMailer(env: ResendEnv, fetcher: typeof fetch = fetch): GuestTransferMailer {
  return {
    async sendTransferInstructions({ to, reference, amountMxn, account, instructionsUrl, startsOn }) {
      const lines = [
        `Para completar tu compra transfiere ${formatPrice(amountMxn)} a esta cuenta:`,
        `CLABE: ${account.clabe}`,
        `Banco: ${account.bank}`,
        `Destinatario: ${account.recipient}`,
        `Concepto: ${reference}`,
        startsOn
          ? `Escribe la referencia en el concepto. ${pendingTransferStartNote(startsOn)}`
          : "Escribe la referencia en el concepto. Tu acceso se abre cuando confirmemos tu transferencia.",
        "",
        `Puedes ver estos datos otra vez en ${instructionsUrl}.`,
        "",
        "Cuando quieras entrar, crea tu cuenta en la app con este mismo correo.",
      ];
      const response = await fetcher("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": `guest-transfer-instructions/${reference}`,
        },
        body: JSON.stringify({
          from: env.from,
          to: [to],
          subject: `Datos para tu transferencia (${reference})`,
          text: lines.join("\n"),
          html: lines.map((line) => `<p>${escapeHtml(line)}</p>`).join(""),
        }),
      });
      if (!response.ok) throw new Error(`Resend refused the guest transfer email (${response.status}): ${await response.text()}`);
    },
  };
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
