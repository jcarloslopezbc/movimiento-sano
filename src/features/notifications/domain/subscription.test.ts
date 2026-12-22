import { describe, expect, it } from "vitest";

import { base64UrlToBytes, bytesToBase64Url, subscriptionRegistration } from "./subscription";

// The VAPID public key travels from the server as base64url text; the browser's
// pushManager.subscribe needs it as raw bytes.
describe("base64UrlToBytes", () => {
  it("decodes base64url, including the URL-safe alphabet and missing padding", () => {
    // "☺" is U+263A: bytes E2 98 BA, base64url "4pi6" (verified against node's base64url).
    const bytes = base64UrlToBytes("4pi6");
    expect(Array.from(bytes)).toEqual([0xe2, 0x98, 0xba]);
    // Padding may be absent in the url-safe alphabet.
    expect(Array.from(base64UrlToBytes("AQID"))).toEqual([1, 2, 3]);
    expect(Array.from(base64UrlToBytes("AQIDBA=="))).toEqual([1, 2, 3, 4]);
  });

  it("rejects junk", () => {
    expect(() => base64UrlToBytes("")).toThrow();
    expect(() => base64UrlToBytes("not@@base64")).toThrow();
  });
});

describe("bytesToBase64Url", () => {
  it("encodes raw bytes as unpadded base64url", () => {
    expect(bytesToBase64Url(new Uint8Array([0xe2, 0x98, 0xba]))).toBe("4pi6");
    expect(bytesToBase64Url(new Uint8Array([1, 2, 3, 4]))).toBe("AQIDBA");
  });
});

// A browser PushSubscription is registered only when it carries the endpoint and both keys the
// database checks (push_subscriptions p256dh/auth lengths).
describe("subscriptionRegistration", () => {
  function fakeSubscription(endpoint: string | null, keys: { p256dh?: number[]; auth?: number[] } | null) {
    return {
      endpoint,
      getKey: (name: string): ArrayBuffer | null => {
        if (!keys) return null;
        const bytes = keys[name as "p256dh" | "auth"];
        return bytes ? new Uint8Array(bytes).buffer : null;
      },
    };
  }

  it("maps the endpoint and both keys", () => {
    const registration = subscriptionRegistration(
      fakeSubscription("https://push.example/abc", { p256dh: [1, 2, 3], auth: [4, 5] }),
    );
    expect(registration).toEqual({ endpoint: "https://push.example/abc", p256dh: "AQID", auth: "BAU" });
  });

  it("returns nothing when a piece is missing", () => {
    expect(subscriptionRegistration(fakeSubscription(null, { p256dh: [1], auth: [2] }))).toBeNull();
    expect(subscriptionRegistration(fakeSubscription("https://push.example/abc", null))).toBeNull();
    expect(
      subscriptionRegistration(fakeSubscription("https://push.example/abc", { auth: [1] })),
    ).toBeNull();
    expect(
      subscriptionRegistration(fakeSubscription("https://push.example/abc", { p256dh: [1] })),
    ).toBeNull();
    // A relative endpoint cannot be a Web Push endpoint (the database requires https).
    expect(subscriptionRegistration(fakeSubscription("/app", { p256dh: [1], auth: [2] }))).toBeNull();
  });
});
