// Supabase limits Auth requests per IP. Our server calls Supabase for every student, so
// without help they would all share the server's IP. With a secret API key, Supabase
// accepts the student's IP in `sb-forwarded-for` and limits each student separately
// (the hosted project must enable `security_sb_forwarded_for_enabled`).

const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const IPV6 = /^[0-9a-f:]+(:(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3})?$/i;

function isIp(value: string) {
  if (IPV4.test(value)) return true;
  return value.includes(":") && value.length <= 45 && IPV6.test(value);
}

// Our reverse proxy (Traefik) appends the address it saw, so the last entry is the one
// we trust; earlier entries come from the browser and can be forged. Supabase rejects
// a malformed value, so anything that is not a plain IP is dropped.
export function clientIpFrom(forwardedFor: string | null | undefined): string | undefined {
  const last = forwardedFor?.split(",").at(-1)?.trim();
  return last && isIp(last) ? last : undefined;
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
