// What the login use cases need from an identity provider (Supabase Auth in production).
export type GatewayOutcome =
  | "ok"
  | "unknown_user"
  | "invalid_token"
  | "rate_limited"
  | "weak_password"
  | "session_expired"
  // The session is older than 24 h: Supabase wants the emailed reauthentication code.
  | "reauthentication_needed"
  | "unavailable";

// Creates accounts with the Supabase admin API (public sign-up stays off in Supabase).
export type AccountOutcome = "created" | "exists" | "unavailable";

export interface AccountRegistry {
  createAccount(email: string, displayName: string): Promise<AccountOutcome>;
}

export interface AuthGateway {
  // Emails a magic link and a one-time code. Must never create an account.
  sendLoginCode(email: string): Promise<GatewayOutcome>;
  verifyLoginCode(email: string, code: string): Promise<GatewayOutcome>;
  verifyLinkToken(tokenHash: string): Promise<GatewayOutcome>;
  signInWithPassword(email: string, password: string): Promise<GatewayOutcome>;
  // Sets the password of the signed-in user; `code` is the emailed reauthentication code.
  updatePassword(password: string, code?: string): Promise<GatewayOutcome>;
  // Emails the signed-in user a reauthentication code.
  sendReauthenticationCode(): Promise<GatewayOutcome>;
}

// Confirms a bot-protection token (Cloudflare Turnstile, odd/tasks/e16-turnstile.md S1). "failed":
// missing, invalid, expired or already used; "unavailable": the provider could not answer.
export type HumanCheckOutcome = "ok" | "failed" | "unavailable";

export interface HumanVerifier {
  verify(token: string, clientIp: string | undefined): Promise<HumanCheckOutcome>;
}
