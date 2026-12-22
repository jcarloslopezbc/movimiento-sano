import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { createWebPushSender, readWebPushEnv } from "./web-push-sender";
import type { PushMessage, PushTarget } from "../application/ports";

const env = { publicKey: "pub-key", privateKey: "priv-key", subject: "mailto:lauravizcaya@movimientosano.online" };
const target: PushTarget = {
  endpoint: "https://push.example/device-1",
  p256dh: "p256dh-key",
  auth: "auth-secret",
};
const message: PushMessage = {
  notificationId: "n-1",
  title: "Nueva venta",
  body: "Fuerza · $1,200 · ana@example.com",
  url: "/admin/pagos",
  tag: "sale:p-1",
  priority: "urgent",
};

describe("readWebPushEnv", () => {
  it("is null until both VAPID keys exist, so nothing is attempted without them", () => {
    expect(readWebPushEnv({})).toBeNull();
    expect(readWebPushEnv({ VAPID_PUBLIC_KEY: "pub" })).toBeNull();
    expect(readWebPushEnv({ VAPID_PUBLIC_KEY: "pub", VAPID_PRIVATE_KEY: "priv" })).toEqual({
      publicKey: "pub",
      privateKey: "priv",
      subject: "mailto:lauravizcaya@movimientosano.online",
    });
    expect(
      readWebPushEnv({ VAPID_PUBLIC_KEY: "pub", VAPID_PRIVATE_KEY: "priv", VAPID_SUBJECT: "mailto:hola@b.mx" })
        ?.subject,
    ).toBe("mailto:hola@b.mx");
  });
});

describe("createWebPushSender", () => {
  it("sends the payload to the device with the VAPID details, high urgency and a TTL", async () => {
    const calls: { subscription: unknown; payload: unknown; options: unknown }[] = [];
    const sender = createWebPushSender(env, async (subscription, payload, options) => {
      calls.push({ subscription, payload, options });
    });
    const result = await sender.send(target, message);
    expect(result).toEqual({ ok: true });
    expect(calls[0]?.subscription).toEqual({
      endpoint: target.endpoint,
      keys: { p256dh: target.p256dh, auth: target.auth },
    });
    expect(JSON.parse(String(calls[0]?.payload))).toEqual({
      title: message.title,
      body: message.body,
      url: message.url,
      tag: message.tag,
      notificationId: message.notificationId,
    });
    expect(calls[0]?.options).toMatchObject({
      TTL: 3600,
      urgency: "high",
      vapidDetails: { subject: env.subject, publicKey: env.publicKey, privateKey: env.privateKey },
    });
  });

  it("uses normal urgency for a regular notice", async () => {
    let urgency: string | undefined;
    const sender = createWebPushSender(env, async (_subscription, _payload, options) => {
      urgency = options?.urgency;
    });
    await sender.send(target, { ...message, priority: "normal" });
    expect(urgency).toBe("normal");
  });

  it("treats 404 and 410 as a device that is gone for good", async () => {
    for (const statusCode of [404, 410]) {
      const sender = createWebPushSender(env, async () => {
        throw Object.assign(new Error("push service said no"), { statusCode });
      });
      const result = await sender.send(target, message);
      expect(result).toMatchObject({ ok: false, permanent: true, statusCode });
    }
  });

  it("treats a server error as a temporary failure worth retrying", async () => {
    const sender = createWebPushSender(env, async () => {
      throw Object.assign(new Error("service unavailable"), { statusCode: 503 });
    });
    const result = await sender.send(target, message);
    expect(result).toMatchObject({ ok: false, permanent: false, statusCode: 503, error: "service unavailable" });
  });

  it("keeps the error short and never throws out of send", async () => {
    const sender = createWebPushSender(env, async () => {
      throw new Error("x".repeat(2000));
    });
    const result = await sender.send(target, message);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.length).toBeLessThanOrEqual(400);
      expect(result.statusCode).toBeUndefined();
    }
  });
});
