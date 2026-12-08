import { parseDisplayName, parseEmail } from "../domain/credentials";
import type { AccountRegistry, AuthGateway } from "./ports";

export type RequestSignUpCodeResult =
  | { status: "sent"; email: string }
  | { status: "invalid_name" }
  | { status: "invalid_email" }
  | { status: "rate_limited" }
  | { status: "unavailable" };

// Self sign-up (odd/tasks/e12-sign-up.md S1): the account is created on the server, then the
// usual login code is emailed; the code gives the session. An email that already has an account
// gets the same answer and just receives a login code, so the form never reveals who is a student.
// `allow` spends one attempt of the visitor's allowance (per IP); only valid requests spend it.
export async function requestSignUpCode(
  registry: AccountRegistry,
  gateway: AuthGateway,
  rawName: string,
  rawEmail: string,
  allow: () => boolean,
): Promise<RequestSignUpCodeResult> {
  const name = parseDisplayName(rawName);
  if (!name.ok) return { status: "invalid_name" };
  const email = parseEmail(rawEmail);
  if (!email.ok) return { status: "invalid_email" };
  if (!allow()) return { status: "rate_limited" };

  const account = await registry.createAccount(email.value, name.value);
  if (account === "unavailable") return { status: "unavailable" };

  switch (await gateway.sendLoginCode(email.value)) {
    case "ok":
    case "unknown_user":
    case "rate_limited":
      return { status: "sent", email: email.value };
    default:
      return { status: "unavailable" };
  }
}
