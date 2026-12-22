import "server-only";

import { sendNotification as webPushSendNotification } from "web-push";

import type { PushMessage, PushResult, PushSender, PushTarget } from "../application/ports";

export type WebPushEnv = { publicKey: string; privateKey: string; subject: string };

// A mailbox the team reads: push services write here if they see a problem with our pushes.
const DEFAULT_SUBJECT = "mailto:lauravizcaya@movimientosano.online";

// Read at runtime, per request (never NEXT_PUBLIC_*): one Docker image serves every environment
// and the VAPID keys only exist in Coolify (push-notifications S5).
export function readWebPushEnv(
  source: Record<string, string | undefined> = process.env,
): WebPushEnv | null {
  const publicKey = source.VAPID_PUBLIC_KEY?.trim();
  const privateKey = source.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject: source.VAPID_SUBJECT?.trim() || DEFAULT_SUBJECT };
}

type SendPush = (
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
  payload: string,
  options: Parameters<typeof webPushSendNotification>[2],
) => Promise<unknown>;

const defaultSend: SendPush = (subscription, payload, options) =>
  webPushSendNotification(subscription, payload, options);

export function createWebPushSender(env: WebPushEnv, send: SendPush = defaultSend): PushSender {
  return {
    async send(target: PushTarget, message: PushMessage): Promise<PushResult> {
      // The payload reaches the phone's lock screen: it carries only what the inbox row already
      // shows and the path to open, never health details or amounts hidden from her.
      const payload = JSON.stringify({
        title: message.title,
        body: message.body,
        url: message.url,
        tag: message.tag,
        notificationId: message.notificationId,
      });
      try {
        await send(
          { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
          payload,
          {
            vapidDetails: {
              subject: env.subject,
              publicKey: env.publicKey,
              privateKey: env.privateKey,
            },
            TTL: 3600,
            urgency: message.priority === "urgent" ? "high" : "normal",
            timeout: 10_000,
          },
        );
        return { ok: true };
      } catch (error) {
        const statusCode = statusOf(error);
        const text = error instanceof Error ? error.message : String(error);
        return {
          ok: false,
          // The push service says this endpoint is gone for good: prune it, never retry.
          permanent: statusCode === 404 || statusCode === 410,
          statusCode,
          error: text.slice(0, 400),
        };
      }
    },
  };
}

function statusOf(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const value = (error as { statusCode?: unknown }).statusCode;
  return typeof value === "number" ? value : undefined;
}
