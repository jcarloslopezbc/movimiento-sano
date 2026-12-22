// Mapping between the browser's PushSubscription and what the database stores (T3). Pure and
// dependency-free: it also converts the server's base64url VAPID key to the bytes
// pushManager.subscribe needs. Usable in the service worker, the client and tests.

const BASE64URL = /^(?:[A-Za-z0-9_-]+={0,2})$/;

// Decodes base64url text (with or without padding) into raw bytes.
export function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  if (!BASE64URL.test(value)) throw new Error(`not base64url: ${value.slice(0, 20)}`);
  let base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  while (base64.length % 4 !== 0) base64 += "=";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

// Encodes raw bytes as unpadded base64url (what web-push and the database accept).
export function bytesToBase64Url(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (const byte of view) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// The smallest shape of a browser PushSubscription this needs, so tests can fake it.
export type SubscriptionLike = {
  endpoint: string | null;
  getKey(name: "p256dh" | "auth"): ArrayBuffer | null;
};

export type SubscriptionRegistration = { endpoint: string; p256dh: string; auth: string };

// The database only accepts an https endpoint with both keys (register_push_subscription); when
// the browser hands over something incomplete there is nothing to register.
export function subscriptionRegistration(subscription: SubscriptionLike): SubscriptionRegistration | null {
  const endpoint = subscription.endpoint;
  if (typeof endpoint !== "string" || !endpoint.startsWith("https://")) return null;
  const p256dh = subscription.getKey("p256dh");
  const auth = subscription.getKey("auth");
  if (!p256dh || !auth) return null;
  return { endpoint, p256dh: bytesToBase64Url(p256dh), auth: bytesToBase64Url(auth) };
}
