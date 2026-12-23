"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import {
  createAuthServerSupabase,
  createServerSupabase,
} from "@/shared/infrastructure/supabase/server";
import { clientIpFrom } from "@/shared/infrastructure/supabase/auth-credentials";
import { createServiceSupabase } from "@/shared/infrastructure/supabase/service";
import { reportRpcFailure } from "@/features/notifications/ui/rpc-failure";

import {
  requestLoginCode,
  resendReauthenticationCode,
  setPassword,
  signInWithPassword,
  verifyLoginCode,
} from "../application/login";
import { checkHuman, needsHumanCheck } from "../application/human-check";
import { AUTH_RESPONSE_MINIMUM_MS, withMinimumDuration } from "../application/minimum-duration";
import { createRateLimiter } from "../application/rate-limiter";
import { requestSignUpCode } from "../application/sign-up";
import { LOGIN_PATH } from "../domain/route-guard";
import { safeNextPath } from "../domain/credentials";
import { createSupabaseAccountRegistry } from "../infrastructure/supabase-account-registry";
import { createSupabaseAuthGateway } from "../infrastructure/supabase-auth-gateway";
import { claimGuestPaymentsAfterSignIn } from "../infrastructure/supabase-guest-payments";
import { createTurnstileVerifier, readTurnstileEnv } from "../infrastructure/cloudflare-turnstile";
import {
  LOGIN_MESSAGES,
  type LoginState,
  PASSWORD_MESSAGES,
  type PasswordFormState,
  refusedState,
} from "./login-state";

async function gateway() {
  return createSupabaseAuthGateway(await createAuthServerSupabase());
}

const field = (formData: FormData, name: string) => String(formData.get(name) ?? "");

// At most 5 sign-ups per visitor IP and hour on this server (odd/tasks/e12-sign-up.md L6). The IP
// is the last X-Forwarded-For entry, the one Traefik appends (spec §auth, per-IP limits); without
// one (local development) there is no limit.
const SIGN_UPS_PER_IP = createRateLimiter({ limit: 5, windowMs: 60 * 60 * 1000 });

// Sign-up creates the account with the admin API (secret key, server only); a missing key or any
// failure there is "unavailable", never a crash of the form.
async function signUp(name: string, email: string) {
  try {
    const registry = createSupabaseAccountRegistry(createServiceSupabase());
    const ip = clientIpFrom((await headers()).get("x-forwarded-for"));
    const allow = () => (ip ? SIGN_UPS_PER_IP.tryAcquire(ip) : true);
    return await requestSignUpCode(registry, await gateway(), name, email, allow);
  } catch (error) {
    console.error("Sign-up is not available", error instanceof Error ? error.message : error);
    return { status: "unavailable" as const };
  }
}

// Turnstile token of the submitted form, checked before anything is emailed or a password is tried
// (odd/tasks/e16-turnstile.md S1). Off while the keys are not configured.
async function humanCheck(formData: FormData) {
  const env = readTurnstileEnv();
  const ip = clientIpFrom((await headers()).get("x-forwarded-for"));
  return checkHuman(env ? createTurnstileVerifier(env.secretKey) : null, field(formData, "cf-turnstile-response"), ip);
}

// One action for the two-step form: "send" emails the code, "verify" checks it.
export async function loginAction(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const intent = field(formData, "intent");
  const email = field(formData, "email");

  if (intent === "change-email" || intent === "use-code") return { step: "email", email };
  if (intent === "use-password") return { step: "password", email };

  if (needsHumanCheck(intent)) {
    const human = await humanCheck(formData);
    if (human !== "ok") {
      const typed = { email, name: field(formData, "name") };
      return refusedState(intent, typed, human === "failed" ? LOGIN_MESSAGES.humanCheck : LOGIN_MESSAGES.unavailable);
    }
  }

  if (intent === "password-sign-in") {
    const result = await withMinimumDuration(
      AUTH_RESPONSE_MINIMUM_MS,
      gateway().then((auth) => signInWithPassword(auth, email, field(formData, "password"))),
    );
    switch (result.status) {
      case "signed_in":
        // A paid guest purchase made with this email is linked and granted here (T3); never blocks login.
        await claimGuestPaymentsAfterSignIn();
        redirect(safeNextPath(field(formData, "next")));
      case "invalid_email":
        return { step: "password", email, error: LOGIN_MESSAGES.invalidEmail };
      case "invalid_credentials":
        return { step: "password", email, error: LOGIN_MESSAGES.invalidCredentials };
      case "rate_limited":
        return { step: "password", email, error: LOGIN_MESSAGES.rateLimited };
      default:
        return { step: "password", email, error: LOGIN_MESSAGES.unavailable };
    }
  }

  if (intent === "sign-up") {
    const name = field(formData, "name");
    const result = await withMinimumDuration(AUTH_RESPONSE_MINIMUM_MS, signUp(name, email));
    switch (result.status) {
      case "sent":
        return { step: "code", email: result.email };
      case "invalid_name":
        return { step: "signup", name, email, error: LOGIN_MESSAGES.invalidName };
      case "invalid_email":
        return { step: "signup", name, email, error: LOGIN_MESSAGES.invalidEmail };
      case "rate_limited":
        return { step: "signup", name, email, error: LOGIN_MESSAGES.signUpRateLimited };
      default:
        return { step: "signup", name, email, error: LOGIN_MESSAGES.unavailable };
    }
  }

  if (intent === "send" || intent === "resend") {
    const result = await withMinimumDuration(
      AUTH_RESPONSE_MINIMUM_MS,
      gateway().then((auth) => requestLoginCode(auth, email)),
    );
    switch (result.status) {
      case "sent":
        return {
          step: "code",
          email: result.email,
          notice: intent === "resend" ? LOGIN_MESSAGES.resent : undefined,
        };
      case "invalid_email":
        return { step: "email", email, error: LOGIN_MESSAGES.invalidEmail };
      default:
        return { step: "email", email, error: LOGIN_MESSAGES.unavailable };
    }
  }

  const result = await verifyLoginCode(await gateway(), email, field(formData, "code"));
  switch (result.status) {
    case "signed_in":
      // A paid guest purchase made with this email is linked and granted here (T3); never blocks login.
      await claimGuestPaymentsAfterSignIn();
      redirect(safeNextPath(field(formData, "next")));
    case "invalid_email":
      return { step: "email", email, error: LOGIN_MESSAGES.invalidEmail };
    case "invalid_code":
      return { step: "code", email, error: LOGIN_MESSAGES.invalidCode };
    case "rate_limited":
      return { step: "code", email, error: LOGIN_MESSAGES.rateLimited };
    default:
      return { step: "code", email, error: LOGIN_MESSAGES.unavailable };
  }
}

export async function signOutAction() {
  const supabase = await createServerSupabase();
  // The global sign-out ends her sessions on every device, so her subscriptions go too and a
  // shared phone stops receiving her notices (push-notifications S5). Run with her session client
  // before the session ends, and never let it block the sign-out itself.
  try {
    // Supabase answers failures in `{ error }`, not as rejected promises (push-notifications T11,
    // T3 R3-003/R4-002): check the field explicitly and only log — sign-out never blocks.
    const { error } = await supabase.rpc("delete_my_push_subscriptions");
    if (error) reportRpcFailure("Could not delete her push subscriptions", error);
  } catch (error) {
    console.error("Could not delete her push subscriptions", error);
  }
  // Global sign-out ends the student's sessions on every device. If the Auth API call
  // fails, still clear this device's cookies so the button always signs out here.
  const { error } = await supabase.auth.signOut();
  if (error) await supabase.auth.signOut({ scope: "local" });
  redirect(LOGIN_PATH);
}

export async function setPasswordAction(
  _previous: PasswordFormState,
  formData: FormData,
): Promise<PasswordFormState> {
  if (field(formData, "intent") === "resend-code") {
    const resent = await resendReauthenticationCode(await gateway());
    switch (resent.status) {
      case "code_required":
        return { status: "code_sent", message: PASSWORD_MESSAGES.codeResent, needsCode: true };
      case "rate_limited":
        return { status: "error", message: PASSWORD_MESSAGES.rateLimited, needsCode: true };
      default:
        return { status: "error", message: PASSWORD_MESSAGES.unavailable, needsCode: true };
    }
  }

  // The code field exists only after Supabase asked for reauthentication.
  const code = formData.has("code") ? field(formData, "code") : undefined;
  const needsCode = code !== undefined;
  const result = await setPassword(
    await gateway(),
    field(formData, "password"),
    field(formData, "confirmation"),
    code,
  );
  switch (result.status) {
    case "updated":
      return { status: "updated", message: PASSWORD_MESSAGES.updated };
    case "code_required":
      return { status: "code_sent", message: PASSWORD_MESSAGES.codeRequired, needsCode: true };
    case "invalid_code":
      return { status: "error", message: PASSWORD_MESSAGES.invalidCode, needsCode: true };
    case "rate_limited":
      return { status: "error", message: PASSWORD_MESSAGES.rateLimited, needsCode: true };
    case "mismatch":
      return { status: "error", message: PASSWORD_MESSAGES.mismatch, needsCode };
    case "too_short":
      return { status: "error", message: PASSWORD_MESSAGES.tooShort, needsCode };
    case "too_long":
      return { status: "error", message: PASSWORD_MESSAGES.tooLong, needsCode };
    case "weak":
      return { status: "error", message: PASSWORD_MESSAGES.weak, needsCode };
    case "session_expired":
      return { status: "error", message: PASSWORD_MESSAGES.sessionExpired, needsCode };
    default:
      return { status: "error", message: PASSWORD_MESSAGES.unavailable, needsCode };
  }
}
