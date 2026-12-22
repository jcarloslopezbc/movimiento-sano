import { describe, expect, it } from "vitest";

import { isAppNoticePath, noticeTargetUrl, parsePushPayload } from "./push-payload";

// The push payload reaches the lock screen, so it is parsed defensively: a malformed or hostile
// payload shows a generic notice instead of breaking the phone's service worker (T3).
describe("parsePushPayload", () => {
  it("reads the fields the sender wrote", () => {
    const payload = parsePushPayload(
      JSON.stringify({
        title: "Pago confirmado",
        body: "Tu programa ya está activo.",
        url: "/app",
        tag: "payment:abc",
        notificationId: "0b6c8e42-1f2a-4c3d-9e5f-6a7b8c9d0e1f",
      }),
    );
    expect(payload).toEqual({
      title: "Pago confirmado",
      body: "Tu programa ya está activo.",
      url: "/app",
      tag: "payment:abc",
      notificationId: "0b6c8e42-1f2a-4c3d-9e5f-6a7b8c9d0e1f",
    });
  });

  it("falls back to a generic notice when the payload is malformed", () => {
    for (const raw of [null, undefined, "", "not json", "[1, 2", "42", '"text"', "null", "[]"]) {
      expect(parsePushPayload(raw)).toEqual({
        title: "Movimiento Sano",
        body: "Tienes un aviso nuevo en tu app.",
        url: "/app",
        tag: null,
        notificationId: null,
      });
    }
  });

  it("keeps only the fields it understands and ignores the rest", () => {
    const payload = parsePushPayload(
      JSON.stringify({ title: 123, body: null, url: "https://evil.example/app", tag: 7, extra: "junk" }),
    );
    expect(payload).toEqual({
      title: "Movimiento Sano",
      body: "Tienes un aviso nuevo en tu app.",
      url: "/app",
      tag: null,
      notificationId: null,
    });
  });

  it("keeps an app path as the url and drops anything else", () => {
    expect(parsePushPayload(JSON.stringify({ url: "/app/revisiones" })).url).toBe("/app/revisiones");
    expect(parsePushPayload(JSON.stringify({ url: "/admin/pagos" })).url).toBe("/admin/pagos");
    expect(parsePushPayload(JSON.stringify({ url: "//evil.example/app" })).url).toBe("/app");
    expect(parsePushPayload(JSON.stringify({ url: "/applesauce" })).url).toBe("/app");
    expect(parsePushPayload(JSON.stringify({ url: "/login" })).url).toBe("/app");
    expect(parsePushPayload(JSON.stringify({ url: "https://evil.example/app" })).url).toBe("/app");
  });
});

// Only screens of the app may open from a notification tap.
describe("isAppNoticePath", () => {
  it("accepts app and admin paths", () => {
    for (const path of ["/app", "/app/", "/app/progreso", "/app/avisos?x=1", "/admin", "/admin/pagos"]) {
      expect(isAppNoticePath(path), path).toBe(true);
    }
  });

  it("rejects everything else", () => {
    for (const path of ["/login", "/applesauce", "/administrator", "/app/../login", "", "/admin2", "/"]) {
      expect(isAppNoticePath(path), `"${path}"`).toBe(false);
    }
  });
});

// The click handler resolves the stored url against the worker's origin: same-origin app paths
// only, never an absolute url to another site.
describe("noticeTargetUrl", () => {
  const origin = "https://app.example";

  it("resolves same-origin app paths", () => {
    expect(noticeTargetUrl("/app/progreso", origin)).toBe("https://app.example/app/progreso");
    expect(noticeTargetUrl("/app", origin)).toBe("https://app.example/app");
    expect(noticeTargetUrl("https://app.example/app/avisos", origin)).toBe("https://app.example/app/avisos");
  });

  it("keeps a safe query string", () => {
    expect(noticeTargetUrl("/app?dia=2&modo=casa", origin)).toBe("https://app.example/app?dia=2&modo=casa");
  });

  it("rejects other origins, non-app paths and junk", () => {
    expect(noticeTargetUrl("https://evil.example/app", origin)).toBeNull();
    expect(noticeTargetUrl("//evil.example/app", origin)).toBeNull();
    expect(noticeTargetUrl("/login", origin)).toBeNull();
    expect(noticeTargetUrl("app/progreso", origin)).toBeNull();
    expect(noticeTargetUrl(undefined, origin)).toBeNull();
    expect(noticeTargetUrl(42, origin)).toBeNull();
    expect(noticeTargetUrl("/app/../../login", origin)).toBeNull();
  });
});
