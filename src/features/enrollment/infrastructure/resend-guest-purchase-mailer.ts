import "server-only";

import type { GuestPurchaseMailer } from "../application/ports";
import { formatPrice } from "../domain/storefront";
import { formatLongDate } from "@/shared/domain/long-date";
import type { ResendEnv } from "./resend-transfer-mailer";

// The steps after a guest card payment (odd/tasks/app-launch-sale.md T2): thanks, what she bought,
// when her access starts and how to create the account with the payment email. Same Resend REST
// pattern as the transfer mailer (no SDK); the idempotency key makes a replayed webhook within
// 24 h return the first send instead of a duplicate email.
export function createResendGuestPurchaseMailer(env: ResendEnv, registerUrl: string, fetcher: typeof fetch = fetch): GuestPurchaseMailer {
  return {
    async sendPurchaseSteps({ to, sessionId, offerTitle, programTitle, amountMxn, startsOn }) {
      const what = `Recibimos tu pago de ${formatPrice(amountMxn)} por ${offerTitle}${programTitle ? ` (${programTitle})` : ""}.`;
      const access = startsOn ? `Tu acceso empieza el ${formatLongDate(startsOn)}.` : null;
      const lines = [
        "¡Gracias por tu compra!",
        "",
        what,
        ...(access ? ["", access] : []),
        "",
        "Tus siguientes pasos:",
        "",
        `1. Crea tu cuenta en ${registerUrl} con este mismo correo (${to}): tu pago quedó ligado a él.`,
        "2. Instala la app en tu celular:",
        "   · Android (Chrome): toca el menú (⋮) y elige «Instalar app».",
        "   · iPhone (Safari): toca el botón Compartir y elige «Agregar a pantalla de inicio».",
        "3. Entra a la app iniciando sesión con el mismo correo.",
      ];
      const response = await fetcher("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": `guest-purchase/${sessionId}`,
        },
        body: JSON.stringify({
          from: env.from,
          to: [to],
          subject: `Tu pago en ${programTitle ?? offerTitle}`,
          text: lines.join("\n"),
          html: lines.map((line) => `<p>${escapeHtml(line)}</p>`).join(""),
        }),
      });
      if (!response.ok) throw new Error(`Resend refused the guest purchase email (${response.status}): ${await response.text()}`);
    },
  };
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
