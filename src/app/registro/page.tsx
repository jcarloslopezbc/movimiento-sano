import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { readTurnstileEnv } from "@/features/auth/infrastructure/cloudflare-turnstile";
import { LoginForm } from "@/features/auth/ui/login-form";
import { LoginScreen } from "@/features/auth/ui/login-screen";

export const metadata: Metadata = {
  title: "Crear cuenta",
};

// The Turnstile site key is read per request, so one image serves staging and production
// (odd/tasks/e16-turnstile.md S3).
async function SignUpForm() {
  await connection();
  return <LoginForm next="/app" signUp turnstileSiteKey={readTurnstileEnv()?.siteKey ?? null} />;
}

// Self sign-up (odd/tasks/e12-sign-up.md S1): name and email, then the same emailed code as the
// login. A signed-in visitor is sent to the app by the proxy.
export default function SignUpPage() {
  return (
    <LoginScreen
      title="Crea tu cuenta"
      description="Escribe tu nombre y tu correo. Te enviaremos un código para entrar, sin contraseña, y después eliges tu programa."
    >
      <Suspense>
        <SignUpForm />
      </Suspense>
    </LoginScreen>
  );
}
