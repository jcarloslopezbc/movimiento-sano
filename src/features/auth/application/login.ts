import { parseEmail, parseLoginCode, parseNewPassword } from "../domain/credentials";
import type { AuthGateway } from "./ports";

export type RequestLoginCodeResult =
  | { status: "sent"; email: string }
  | { status: "invalid_email" }
  | { status: "unavailable" };

// Accounts are created on purchase, so an unknown email gets the same answer as a
// known one: the form must not reveal who is a student. That includes rate limiting:
// Supabase throttles only existing accounts, so "too many requests" is answered as "sent".
export async function requestLoginCode(
  gateway: AuthGateway,
  rawEmail: string,
): Promise<RequestLoginCodeResult> {
  const email = parseEmail(rawEmail);
  if (!email.ok) return { status: "invalid_email" };

  const outcome = await gateway.sendLoginCode(email.value);
  switch (outcome) {
    case "ok":
    case "unknown_user":
    case "rate_limited":
      return { status: "sent", email: email.value };
    default:
      return { status: "unavailable" };
  }
}

export type VerifyResult =
  | { status: "signed_in" }
  | { status: "invalid_email" }
  | { status: "invalid_code" }
  | { status: "rate_limited" }
  | { status: "unavailable" };

export async function verifyLoginCode(
  gateway: AuthGateway,
  rawEmail: string,
  rawCode: string,
): Promise<VerifyResult> {
  const email = parseEmail(rawEmail);
  if (!email.ok) return { status: "invalid_email" };
  const code = parseLoginCode(rawCode);
  if (!code.ok) return { status: "invalid_code" };

  const outcome = await gateway.verifyLoginCode(email.value, code.value);
  switch (outcome) {
    case "ok":
      return { status: "signed_in" };
    case "invalid_token":
    case "unknown_user":
      return { status: "invalid_code" };
    case "rate_limited":
      return { status: "rate_limited" };
    default:
      return { status: "unavailable" };
  }
}

export type VerifyLinkResult = { status: "signed_in" } | { status: "invalid_link" };

export async function verifyLinkToken(
  gateway: AuthGateway,
  tokenHash: string | null,
): Promise<VerifyLinkResult> {
  if (!tokenHash) return { status: "invalid_link" };

  const outcome = await gateway.verifyLinkToken(tokenHash);
  return outcome === "ok" ? { status: "signed_in" } : { status: "invalid_link" };
}

export type PasswordSignInResult =
  | { status: "signed_in" }
  | { status: "invalid_email" }
  | { status: "invalid_credentials" }
  | { status: "rate_limited" }
  | { status: "unavailable" };

// Wrong password, unknown email and an account without a password give the same answer.
export async function signInWithPassword(
  gateway: AuthGateway,
  rawEmail: string,
  password: string,
): Promise<PasswordSignInResult> {
  const email = parseEmail(rawEmail);
  if (!email.ok) return { status: "invalid_email" };
  if (!password) return { status: "invalid_credentials" };

  const outcome = await gateway.signInWithPassword(email.value, password);
  switch (outcome) {
    case "ok":
      return { status: "signed_in" };
    case "invalid_token":
    case "unknown_user":
      return { status: "invalid_credentials" };
    case "rate_limited":
      return { status: "rate_limited" };
    default:
      return { status: "unavailable" };
  }
}

export type SetPasswordResult =
  | { status: "updated" }
  | { status: "code_required" }
  | { status: "invalid_code" }
  | { status: "rate_limited" }
  | { status: "mismatch" }
  | { status: "too_short" }
  | { status: "too_long" }
  | { status: "weak" }
  | { status: "session_expired" }
  | { status: "unavailable" };

// With secure_password_change, a session older than 24 h needs the code Supabase emails
// (reauthentication). The first attempt asks for it; the second sends it with the password.
export async function setPassword(
  gateway: AuthGateway,
  password: string,
  confirmation: string,
  rawCode?: string,
): Promise<SetPasswordResult> {
  if (password !== confirmation) return { status: "mismatch" };
  const parsed = parseNewPassword(password);
  if (!parsed.ok) return { status: parsed.reason };

  let code: string | undefined;
  if (rawCode !== undefined) {
    const parsedCode = parseLoginCode(rawCode);
    if (!parsedCode.ok) return { status: "invalid_code" };
    code = parsedCode.value;
  }

  const outcome = await gateway.updatePassword(parsed.value, code);
  switch (outcome) {
    case "ok":
      return { status: "updated" };
    case "reauthentication_needed":
      return resendReauthenticationCode(gateway);
    case "invalid_token":
      return { status: "invalid_code" };
    case "weak_password":
      return { status: "weak" };
    case "session_expired":
      return { status: "session_expired" };
    default:
      return { status: "unavailable" };
  }
}

export type ReauthenticationCodeResult =
  | { status: "code_required" }
  | { status: "rate_limited" }
  | { status: "unavailable" };

export async function resendReauthenticationCode(
  gateway: AuthGateway,
): Promise<ReauthenticationCodeResult> {
  const outcome = await gateway.sendReauthenticationCode();
  switch (outcome) {
    case "ok":
      return { status: "code_required" };
    case "rate_limited":
      return { status: "rate_limited" };
    default:
      return { status: "unavailable" };
  }
}
