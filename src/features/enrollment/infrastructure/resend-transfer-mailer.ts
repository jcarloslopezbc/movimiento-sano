import "server-only";

import { formatLongDate } from "@/shared/domain/long-date";

import { formatPrice } from "../domain/storefront";
import type { TransferMailer } from "../application/ports";

export type ResendEnv = { apiKey: string; from: string };

// The verified Resend domain staging already sends auth codes from (supabase/config.toml).
const DEFAULT_FROM = "Movimiento Sano <pagos@mail.lauravizcaya.com>";

// Null without RESEND_API_KEY: the app then shows the transfer details on the page only.
export function readResendEnv(source: Record<string, string | undefined> = process.env): ResendEnv | null {
  const apiKey = source.RESEND_API_KEY?.trim();
  if (!apiKey) return null;
  return { apiKey, from: source.TRANSFER_EMAIL_FROM?.trim() || DEFAULT_FROM };
}

// Transfer instructions through Resend's REST API (no SDK). One email per reference: the
// idempotency key makes a repeated request within 24 h return the first send.
export function createResendTransferMailer(env: ResendEnv, fetcher: typeof fetch = fetch): TransferMailer {
  return {
    async sendTransferInstructions({ to, reference, amountMxn, account, startsOn }) {
      const amount = formatPrice(amountMxn);
      const lines = [
        `Para completar tu compra transfiere ${amount} a esta cuenta:`,
        `CLABE: ${account.clabe}`,
        `Banco: ${account.bank}`,
        `Destinatario: ${account.recipient}`,
        `Concepto: ${reference}`,
        startsOn
          ? `Escribe la referencia en el concepto. Cuando confirmemos tu transferencia, tu programa empieza el ${formatLongDate(startsOn)}.`
          : "Escribe la referencia en el concepto. Tu acceso se abre cuando confirmemos tu transferencia.",
      ];
      const response = await fetcher("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": `transfer-instructions/${reference}`,
        },
        body: JSON.stringify({
          from: env.from,
          to: [to],
          subject: `Datos para tu transferencia (${reference})`,
          text: lines.join("\n"),
          html: lines.map((line) => `<p>${escapeHtml(line)}</p>`).join(""),
        }),
      });
      if (!response.ok) throw new Error(`Resend refused the transfer email (${response.status}): ${await response.text()}`);
    },
  };
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
