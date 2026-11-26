import { AuthApiError, AuthSessionMissingError } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { toOutcome } = await import("./supabase-auth-gateway");

const apiError = (code: string, status: number) => new AuthApiError("message", status, code);

describe("toOutcome", () => {
  it.each([
    ["otp_disabled", 422, "unknown_user"],
    ["signup_disabled", 422, "unknown_user"],
    ["otp_expired", 403, "invalid_token"],
    ["invalid_credentials", 400, "invalid_token"],
    ["weak_password", 422, "weak_password"],
    ["same_password", 422, "ok"],
    ["session_not_found", 403, "session_expired"],
    ["reauthentication_needed", 400, "reauthentication_needed"],
    ["reauthentication_not_valid", 422, "invalid_token"],
    ["over_email_send_rate_limit", 429, "rate_limited"],
    ["over_request_rate_limit", 429, "rate_limited"],
    ["something_new", 429, "rate_limited"],
    ["unexpected_failure", 500, "unavailable"],
  ])("maps %s (%i) to %s", (code, status, expected) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(toOutcome(apiError(code, status))).toBe(expected);
  });

  it("maps a revoked session to session_expired (auth-js drops the session_not_found code)", () => {
    expect(toOutcome(new AuthSessionMissingError())).toBe("session_expired");
  });

  it("maps no error to ok", () => {
    expect(toOutcome(null)).toBe("ok");
  });
});
