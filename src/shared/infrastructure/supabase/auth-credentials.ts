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
