// What the login use cases need from an identity provider (Supabase Auth in production).
export type GatewayOutcome =
  | "ok"
  | "unknown_user"
  | "invalid_token"
  | "rate_limited"
  | "weak_password"
  | "session_expired"
  | "unavailable";

export interface AuthGateway {
  // Emails a magic link and a one-time code. Must never create an account.
  sendLoginCode(email: string): Promise<GatewayOutcome>;
  verifyLoginCode(email: string, code: string): Promise<GatewayOutcome>;
  verifyLinkToken(tokenHash: string): Promise<GatewayOutcome>;
  signInWithPassword(email: string, password: string): Promise<GatewayOutcome>;
  // Sets the password of the signed-in user.
  updatePassword(password: string): Promise<GatewayOutcome>;
}
