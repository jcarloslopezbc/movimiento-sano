import type { HumanCheckOutcome, HumanVerifier } from "./ports";

// Login form actions that email a code or try a password: each needs a fresh token
// (odd/tasks/e16-turnstile.md S1). Entering the code and switching steps do not.
const PROTECTED_INTENTS = new Set(["send", "resend", "password-sign-in", "sign-up"]);

export function needsHumanCheck(intent: string): boolean {
  return PROTECTED_INTENTS.has(intent);
}

// Without a verifier (Turnstile not configured, local development) every request passes.
export async function checkHuman(verifier: HumanVerifier | null, token: string, clientIp: string | undefined): Promise<HumanCheckOutcome> {
  if (!verifier) return "ok";
  const trimmed = token.trim();
  if (!trimmed) return "failed";
  return verifier.verify(trimmed, clientIp);
}
