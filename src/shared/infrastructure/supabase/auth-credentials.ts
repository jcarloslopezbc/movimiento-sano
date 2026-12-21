// Supabase limits Auth requests per IP. Our server calls Supabase for every student, so
// without help they would all share the server's IP. With a secret API key, Supabase
// accepts the student's IP in `sb-forwarded-for` and limits each student separately
// (the hosted project must enable `security_sb_forwarded_for_enabled`).

import { isIP } from "node:net";

import { readSupabaseAuthSecretKey } from "./env";

// Our reverse proxy (Traefik) appends the address it saw, so the last entry is the one
// we trust; earlier entries come from the browser and can be forged. Supabase rejects
// a malformed value, so anything that is not a plain IP is dropped.
export function clientIpFrom(forwardedFor: string | null | undefined): string | undefined {
  const last = forwardedFor?.split(",").at(-1)?.trim();
  // isIP accepts IPv6 zone ids ("fe80::1%eth0"); those are never a client address.
  return last && !last.includes("%") && isIP(last) !== 0 ? last : undefined;
}

// The public checkout endpoints can also be reached through the landing nginx proxy: it overwrites
// `X-Client-IP` with the real TCP peer (`$remote_addr`), while the app's reverse proxy appends the
// landing proxy's own address as the last X-Forwarded-For entry. `X-Client-IP` is trusted ONLY when
// that last entry is a landing proxy listed in `LANDING_PROXY_IPS`; a direct caller cannot forge it
// (their own address ends the chain) and can never bypass the per-IP limit by rotating the header.
// Otherwise the limiter keys on the last X-Forwarded-For entry, like the sign-up limit.
export function checkoutIpFrom(
  forwardedFor: string | null | undefined,
  clientIp: string | null | undefined,
  trustedProxies: string | null | undefined = process.env.LANDING_PROXY_IPS,
): string | undefined {
  const proxy = clientIpFrom(forwardedFor);
  const trusted = (trustedProxies ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (!proxy || !trusted.includes(proxy)) return proxy;
  const direct = clientIp?.split(",")[0]?.trim();
  if (direct && !direct.includes("%") && isIP(direct) !== 0) return direct;
  return proxy;
}

export type SupabaseAuthCredentials = { key: string; headers: Record<string, string> };

export function supabaseAuthCredentials(
  publishableKey: string,
  authSecretKey: string | undefined,
  clientIp: string | undefined,
): SupabaseAuthCredentials {
  // The secret key is only worth using when there is an IP to forward.
  if (!authSecretKey || !clientIp) return { key: publishableKey, headers: {} };
  return { key: authSecretKey, headers: { "sb-forwarded-for": clientIp } };
}

// Used by the auth client and the proxy. A malformed key must not take every page down:
// it falls back to the publishable key (no forwarding) and the health check reports it.
export function resolveAuthCredentials(
  publishableKey: string,
  forwardedFor: string | null | undefined,
  source: Record<string, string | undefined> = process.env,
): SupabaseAuthCredentials {
  let authSecretKey: string | undefined;
  try {
    authSecretKey = readSupabaseAuthSecretKey(source);
  } catch (error) {
    console.error((error as Error).message);
  }
  return supabaseAuthCredentials(publishableKey, authSecretKey, clientIpFrom(forwardedFor));
}
