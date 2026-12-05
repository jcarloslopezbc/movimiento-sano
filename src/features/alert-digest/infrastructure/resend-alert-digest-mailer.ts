import "server-only";

import type { AlertDigestMailer, DigestAlert, DigestAlertKind } from "../application/ports";

export type AlertDigestMailEnv = { apiKey: string; from: string; appUrl: string | null };

// Same verified Resend domain as the transfer emails; any local part works.
const DEFAULT_FROM = "Movimiento Sano <alertas@mail.lauravizcaya.com>";

// Null without RESEND_API_KEY: the route then refuses before it claims any alert.
export function readAlertDigestMailEnv(source: Record<string, string | undefined> = process.env): AlertDigestMailEnv | null {
  const apiKey = source.RESEND_API_KEY?.trim();
  if (!apiKey) return null;
  const appUrl = source.APP_URL?.trim().replace(/\/+$/, "");
  return { apiKey, from: source.ALERTS_DIGEST_FROM?.trim() || DEFAULT_FROM, appUrl: appUrl || null };
}

const KIND_LABEL: Record<DigestAlertKind, string> = {
  pain_reported: "Dolor reportado",
  high_fatigue_streak: "Fatiga alta sostenida",
  inactive: "Inactividad",
};

function detail(alert: DigestAlert): string {
  const { payload } = alert;
  if (alert.kind === "inactive" && typeof payload.days === "number") return `${payload.days} días sin sesión completada`;
  if (alert.kind === "high_fatigue_streak" && typeof payload.weeks === "number" && typeof payload.threshold === "number") {
    return `fatiga de ${payload.threshold} o más en ${payload.weeks} check-ins seguidos`;
  }
  if (alert.kind === "pain_reported" && Array.isArray(payload.pain_zones) && payload.pain_zones.length > 0) {
    return `zonas: ${payload.pain_zones.join(", ")}`;
  }
  return "";
}

// One digest email through Resend's REST API (no SDK) to all the staff. The idempotency key is the
// claimed window, so a repeated send of the same digest within 24 h returns the first one.
export function createResendAlertDigestMailer(env: AlertDigestMailEnv, fetcher: typeof fetch = fetch): AlertDigestMailer {
  return {
    async send({ to, alerts, digestKey }) {
      const count = alerts.length;
      const items = alerts.map((alert) => {
        const extra = detail(alert);
        return { title: `${KIND_LABEL[alert.kind]}: ${alert.student}`, extra };
      });
      const link = env.appUrl ? `${env.appUrl}/admin` : null;
      const intro = count === 1 ? "Hay 1 alerta nueva desde el resumen anterior." : `Hay ${count} alertas nuevas desde el resumen anterior.`;
      const text = [intro, "", ...items.map((i) => `- ${i.title}${i.extra ? ` (${i.extra})` : ""}`), ...(link ? ["", `Revisa la bandeja: ${link}`] : [])].join("\n");
      const html =
        `<p>${intro}</p><ul>` +
        items.map((i) => `<li>${escapeHtml(i.title)}${i.extra ? ` (${escapeHtml(i.extra)})` : ""}</li>`).join("") +
        "</ul>" +
        (link ? `<p><a href="${escapeHtml(link)}">Revisa la bandeja de alertas</a>: ${escapeHtml(link)}</p>` : "");

      const response = await fetcher("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": `alerts-digest/${digestKey}`,
        },
        body: JSON.stringify({
          from: env.from,
          to,
          subject: count === 1 ? "1 alerta nueva de alumnas" : `${count} alertas nuevas de alumnas`,
          text,
          html,
        }),
      });
      if (!response.ok) throw new Error(`Resend refused the alert digest (${response.status}): ${await response.text()}`);
    },
  };
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
