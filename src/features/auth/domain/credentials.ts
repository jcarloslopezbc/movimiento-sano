// Pure validation for the login flow. No I/O.

export type Parsed<T> = { ok: true; value: T } | { ok: false };

// Pragmatic check: one "@", no spaces, a dot in the domain. Supabase validates the rest.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseEmail(raw: string): Parsed<string> {
  const value = raw.trim().toLowerCase();
  return EMAIL_PATTERN.test(value) ? { ok: true, value } : { ok: false };
}

// Matches `otp_length = 6` in supabase/config.toml.
export const LOGIN_CODE_LENGTH = 6;
const CODE_PATTERN = new RegExp(`^\\d{${LOGIN_CODE_LENGTH}}$`);

export function parseLoginCode(raw: string): Parsed<string> {
  const value = raw.replace(/\s+/g, "");
  return CODE_PATTERN.test(value) ? { ok: true, value } : { ok: false };
}

export const DEFAULT_SIGNED_IN_PATH = "/app";

// Only same-site paths: blocks open redirects such as "//evil.example" or "/\evil.example".
export function safeNextPath(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) {
    return DEFAULT_SIGNED_IN_PATH;
  }
  return raw;
}
