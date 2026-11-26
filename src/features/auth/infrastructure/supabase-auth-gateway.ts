import "server-only";

import { type AuthError, isAuthSessionMissingError, type SupabaseClient } from "@supabase/supabase-js";

import type { AuthGateway, GatewayOutcome } from "../application/ports";

// Error codes observed from Supabase Auth (see docs/technical-spec.md, auth section).
export function toOutcome(error: AuthError | null): GatewayOutcome {
  if (!error) return "ok";
  // auth-js turns Supabase's 403 session_not_found (session revoked elsewhere, for example
  // by a global sign-out) into AuthSessionMissingError, which has no code.
  if (isAuthSessionMissingError(error)) return "session_expired";
  switch (error.code) {
    // Returned by signInWithOtp when shouldCreateUser is false and the email has no account.
    case "otp_disabled":
    // Possible when public sign-ups are disabled on the project; same meaning here.
    case "signup_disabled":
    case "user_not_found":
      return "unknown_user";
    case "otp_expired":
    case "invalid_credentials":
    // Wrong or expired reauthentication code.
    case "reauthentication_not_valid":
      return "invalid_token";
    case "weak_password":
      return "weak_password";
    // Saving the current password again is not an error for the student.
    case "same_password":
      return "ok";
    // The session was revoked elsewhere (for example a global sign-out on another device).
    case "session_not_found":
      return "session_expired";
    // secure_password_change: the session is older than 24 h.
    case "reauthentication_needed":
      return "reauthentication_needed";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "rate_limited";
  }
  if (error.status === 429) return "rate_limited";
  console.error("Supabase Auth error", { code: error.code, status: error.status });
  return "unavailable";
}

export function createSupabaseAuthGateway(supabase: SupabaseClient): AuthGateway {
  return {
    async sendLoginCode(email) {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        // Accounts are created on purchase or by the coach, never from the login form.
        options: { shouldCreateUser: false },
      });
      return toOutcome(error);
    },
    async verifyLoginCode(email, code) {
      const { error } = await supabase.auth.verifyOtp({ email, token: code, type: "email" });
      return toOutcome(error);
    },
    async verifyLinkToken(tokenHash) {
      const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "email" });
      return toOutcome(error);
    },
    async signInWithPassword(email, password) {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      return toOutcome(error);
    },
    async updatePassword(password, code) {
      const { error } = await supabase.auth.updateUser(
        code === undefined ? { password } : { password, nonce: code },
      );
      return toOutcome(error);
    },
    async sendReauthenticationCode() {
      const { error } = await supabase.auth.reauthenticate();
      return toOutcome(error);
    },
  };
}
