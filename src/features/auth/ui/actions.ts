"use server";

import { redirect } from "next/navigation";

import {
  createAuthServerSupabase,
  createServerSupabase,
} from "@/shared/infrastructure/supabase/server";
import { createServiceSupabase } from "@/shared/infrastructure/supabase/service";

import {
  requestLoginCode,
  resendReauthenticationCode,
  setPassword,
  signInWithPassword,
  verifyLoginCode,
} from "../application/login";
import { AUTH_RESPONSE_MINIMUM_MS, withMinimumDuration } from "../application/minimum-duration";
import { requestSignUpCode } from "../application/sign-up";
import { LOGIN_PATH } from "../domain/route-guard";
import { safeNextPath } from "../domain/credentials";
import { createSupabaseAccountRegistry } from "../infrastructure/supabase-account-registry";
import { createSupabaseAuthGateway } from "../infrastructure/supabase-auth-gateway";
import {
  LOGIN_MESSAGES,
  type LoginState,
  PASSWORD_MESSAGES,
  type PasswordFormState,
} from "./login-state";

async function gateway() {
  return createSupabaseAuthGateway(await createAuthServerSupabase());
}

const field = (formData: FormData, name: string) => String(formData.get(name) ?? "");

// Sign-up creates the account with the admin API (secret key, server only); a missing key or any
// failure there is "unavailable", never a crash of the form.
async function signUp(name: string, email: string) {
  try {
    const registry = createSupabaseAccountRegistry(createServiceSupabase());
    return await requestSignUpCode(registry, await gateway(), name, email);
  } catch (error) {
    console.error("Sign-up is not available", error instanceof Error ? error.message : error);
    return { status: "unavailable" as const };
  }
}

// One action for the two-step form: "send" emails the code, "verify" checks it.
export async function loginAction(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const intent = field(formData, "intent");
  const email = field(formData, "email");

  if (intent === "change-email" || intent === "use-code") return { step: "email", email };
  if (intent === "use-password") return { step: "password", email };

  if (intent === "password-sign-in") {
    const result = await withMinimumDuration(
      AUTH_RESPONSE_MINIMUM_MS,
      gateway().then((auth) => signInWithPassword(auth, email, field(formData, "password"))),
    );
    switch (result.status) {
      case "signed_in":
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
