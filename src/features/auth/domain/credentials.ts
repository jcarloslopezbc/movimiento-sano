// Pure validation for the login flow. No I/O.

export type Parsed<T> = { ok: true; value: T } | { ok: false };

// Pragmatic check: one "@", no spaces, a dot in the domain. Supabase validates the rest.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseEmail(raw: string): Parsed<string> {
  const value = raw.trim().toLowerCase();
  return EMAIL_PATTERN.test(value) ? { ok: true, value } : { ok: false };
}

// Her name on sign-up, stored as the profile's display name: blanks at both ends (Unicode spaces
// included, like normalize_display_name() in the database) are dropped; 1 to 80 characters.
export const DISPLAY_NAME_MAX_LENGTH = 80;

export function parseDisplayName(raw: string): Parsed<string> {
  const value = raw.replace(/^[\s\u0085\u00a0\u1680\u2000-\u200b\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\s\u0085\u00a0\u1680\u2000-\u200b\u2028\u2029\u202f\u205f\u3000\ufeff]+$/g, "");
  const length = [...value].length;
  return length >= 1 && length <= DISPLAY_NAME_MAX_LENGTH ? { ok: true, value } : { ok: false };
}

// Matches `otp_length = 6` in supabase/config.toml.
export const LOGIN_CODE_LENGTH = 6;
const CODE_PATTERN = new RegExp(`^\\d{${LOGIN_CODE_LENGTH}}$`);

export function parseLoginCode(raw: string): Parsed<string> {
  const value = raw.replace(/\s+/g, "");
  return CODE_PATTERN.test(value) ? { ok: true, value } : { ok: false };
}

export const PASSWORD_MIN_LENGTH = 8;
// bcrypt (used by Supabase Auth) ignores everything after 72 bytes.
const PASSWORD_MAX_BYTES = 72;

export type NewPasswordProblem = "too_short" | "too_long";

export function parseNewPassword(
  raw: string,
): { ok: true; value: string } | { ok: false; reason: NewPasswordProblem } {
  // Count characters (code points), not UTF-16 units: an emoji is one character.
  // Spaces inside a passphrase count; leading and trailing blanks do not.
  if ([...raw.trim()].length < PASSWORD_MIN_LENGTH) return { ok: false, reason: "too_short" };
  if (new TextEncoder().encode(raw).length > PASSWORD_MAX_BYTES) {
    return { ok: false, reason: "too_long" };
  }
  return { ok: true, value: raw };
}

export const DEFAULT_SIGNED_IN_PATH = "/app";

// Placeholder origin: only used to check where the browser would resolve the path.
const PROBE_ORIGIN = "https://same-site.invalid";

// Only same-site paths. Parses the value the way browsers do (WHATWG URL drops tab, CR
// and LF, and treats "\\" as "/"), so tricks like "/\t/evil.example" or "/\\evil.example"
// cannot become a protocol-relative URL. Returns the normalized path, never the raw input.
export function safeNextPath(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith("/")) return DEFAULT_SIGNED_IN_PATH;

  let url: URL;
  try {
    url = new URL(raw, PROBE_ORIGIN);
  } catch {
    return DEFAULT_SIGNED_IN_PATH;
  }
  if (url.origin !== PROBE_ORIGIN) return DEFAULT_SIGNED_IN_PATH;

  const path = `${url.pathname}${url.search}${url.hash}`;
  // A normalized path starting with "//" would still be protocol-relative.
  return path.startsWith("//") ? DEFAULT_SIGNED_IN_PATH : path;
}
