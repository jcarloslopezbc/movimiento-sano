"use server";

import { redirect } from "next/navigation";

import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { requestLoginCode, verifyLoginCode } from "../application/login";
import { LOGIN_PATH } from "../domain/route-guard";
import { safeNextPath } from "../domain/credentials";
import { createSupabaseAuthGateway } from "../infrastructure/supabase-auth-gateway";
import { LOGIN_MESSAGES, type LoginState } from "./login-state";

async function gateway() {
  return createSupabaseAuthGateway(await createServerSupabase());
}

const field = (formData: FormData, name: string) => String(formData.get(name) ?? "");

// One action for the two-step form: "send" emails the code, "verify" checks it.
export async function loginAction(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const intent = field(formData, "intent");
  const email = field(formData, "email");

  if (intent === "change-email") return { step: "email", email };

  if (intent === "send" || intent === "resend") {
    const result = await requestLoginCode(await gateway(), email);
    switch (result.status) {
      case "sent":
        return {
          step: "code",
          email: result.email,
          notice: intent === "resend" ? LOGIN_MESSAGES.resent : undefined,
        };
      case "invalid_email":
        return { step: "email", email, error: LOGIN_MESSAGES.invalidEmail };
      case "rate_limited":
        return intent === "resend"
          ? { step: "code", email, error: LOGIN_MESSAGES.rateLimited }
          : { step: "email", email, error: LOGIN_MESSAGES.rateLimited };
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
  await supabase.auth.signOut();
  redirect(LOGIN_PATH);
}
