import "server-only";

import type { ReviewAnswerMailer } from "../application/ports";

export type ReviewMailEnv = { apiKey: string; from: string; appUrl: string };

// The verified Resend domain the other app emails send from.
const DEFAULT_FROM = "Movimiento Sano <revisiones@mail.lauravizcaya.com>";

// Null without RESEND_API_KEY or APP_URL: the answer is then only shown in the app.
export function readReviewMailEnv(source: Record<string, string | undefined> = process.env): ReviewMailEnv | null {
  const apiKey = source.RESEND_API_KEY?.trim();
  const appUrl = source.APP_URL?.trim().replace(/\/+$/, "");
  if (!apiKey || !appUrl) return null;
  return { apiKey, from: source.REVIEW_EMAIL_FROM?.trim() || DEFAULT_FROM, appUrl };
}

// "Your answer is ready" through Resend's REST API (no SDK). The answer itself stays in the app;
// the idempotency key sends one email per review.
export function createResendReviewMailer(env: ReviewMailEnv, fetcher: typeof fetch = fetch): ReviewAnswerMailer {
  return {
    async sendAnswerReady({ to, reviewId, exercise }) {
      const link = `${env.appUrl}/app/revisiones`;
      const lines = [`Tu coach ya respondió tu revisión de técnica: ${exercise}.`, `Léela en la app: ${link}`];
      const response = await fetcher("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": `review-answer/${reviewId}`,
        },
        body: JSON.stringify({
          from: env.from,
          to: [to],
          subject: "Tu revisión de técnica está lista",
          text: lines.join("\n"),
          html: `<p>Tu coach ya respondió tu revisión de técnica: ${escapeHtml(exercise)}.</p><p><a href="${escapeHtml(link)}">Leer la respuesta</a></p>`,
        }),
      });
      if (!response.ok) throw new Error(`Resend refused the review email (${response.status}): ${await response.text()}`);
    },
  };
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
