import type { Metadata } from "next";
import { Suspense } from "react";

import { safeNextPath } from "@/features/auth/domain/credentials";
import { readTurnstileEnv } from "@/features/auth/infrastructure/cloudflare-turnstile";
import { LoginForm } from "@/features/auth/ui/login-form";
import { LOGIN_MESSAGES } from "@/features/auth/ui/login-state";
import { LoginScreen } from "@/features/auth/ui/login-screen";

export const metadata: Metadata = {
  title: "Iniciar sesión",
};

async function LoginFormWithParams({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = safeNextPath(typeof params.next === "string" ? params.next : null);
  const initialError = params.error === "enlace" ? LOGIN_MESSAGES.invalidLink : undefined;
  // Read per request, so one image serves staging and production (odd/tasks/e16-turnstile.md S3).
  return <LoginForm next={next} initialError={initialError} turnstileSiteKey={readTurnstileEnv()?.siteKey ?? null} />;
}

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <LoginScreen>
      <Suspense>
        <LoginFormWithParams {...props} />
      </Suspense>
    </LoginScreen>
  );
}
