import { parseEmail, parseLoginCode } from "../domain/credentials";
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
