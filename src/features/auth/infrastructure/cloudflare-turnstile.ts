import "server-only";

import type { HumanVerifier } from "../application/ports";

// Cloudflare Turnstile server-side validation
// (https://developers.cloudflare.com/turnstile/get-started/server-side-validation/). Each token is
// valid once, for 300 seconds. The secret key never leaves the server.

export type TurnstileEnv = { siteKey: string; secretKey: string };

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TIMEOUT_MS = 10_000;
// Our own configuration is wrong: not the visitor's fault, so it is reported as unavailable.
const CONFIGURATION_ERRORS = new Set(["missing-input-secret", "invalid-input-secret"]);

// Read at request time, so one image serves staging and production. Without both keys Turnstile is
// off and the forms work as before (local development).
export function readTurnstileEnv(source: Record<string, string | undefined> = process.env): TurnstileEnv | null {
  const siteKey = source.TURNSTILE_SITE_KEY?.trim();
  const secretKey = source.TURNSTILE_SECRET_KEY?.trim();
  if (siteKey && secretKey) return { siteKey, secretKey };
  // Half configured: the protection is off, which must not go unnoticed.
  if (siteKey || secretKey) console.error("Turnstile is off: set both TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY");
  return null;
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export function createTurnstileVerifier(secretKey: string, fetchImpl: Fetch = fetch): HumanVerifier {
  return {
    async verify(token, clientIp) {
      const body = new URLSearchParams({ secret: secretKey, response: token });
      if (clientIp) body.set("remoteip", clientIp);
      try {
        const response = await fetchImpl(SITEVERIFY_URL, { method: "POST", body, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (!response.ok) {
          console.error("Turnstile siteverify failed", { status: response.status });
          return "unavailable";
        }
        const result = (await response.json()) as { success?: boolean; "error-codes"?: string[] };
        if (result.success === true) return "ok";
        const codes = result["error-codes"] ?? [];
        if (codes.some((code) => CONFIGURATION_ERRORS.has(code))) {
          console.error("Turnstile is misconfigured", { codes });
          return "unavailable";
        }
        return "failed";
      } catch (error) {
        console.error("Turnstile siteverify failed", { error: error instanceof Error ? error.message : String(error) });
        return "unavailable";
      }
    },
  };
}
