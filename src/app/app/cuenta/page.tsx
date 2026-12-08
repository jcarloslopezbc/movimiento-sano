import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { signOutAction } from "@/features/auth/ui/actions";
import { PasswordForm } from "@/features/auth/ui/password-form";
import { requireOnboarded } from "@/features/onboarding/ui/require-onboarded";
import { SignOutButton } from "@/features/workout-session/ui/sign-out-button";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";
import { buttonVariants } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = {
  title: "Mi cuenta",
};

// Per-request content: never prerendered, so no CDN or cache serves the form without the
// proxy's session check. A student who owes the onboarding is sent there first.
async function DynamicPasswordForm() {
  await connection();
  await requireOnboarded();
  return <PasswordForm />;
}

// Who is signed in (for shared phones) and the sign-out, which first sends the sets left on this
// phone (odd/tasks/e5-workout-session.md S5).
async function Session() {
  await connection();
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const email = typeof data?.claims.email === "string" ? data.claims.email : "";
  const userId = typeof data?.claims.sub === "string" ? data.claims.sub : "";
  return (
    <div className="flex flex-col gap-3">
      <p className="text-center text-sm text-muted-foreground">
        Entraste como <strong className="text-foreground">{email}</strong>.
      </p>
      <SignOutButton userId={userId} signOut={signOutAction} />
    </div>
  );
}

export default function AccountPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex flex-col gap-1 text-center">
        <p className="eyebrow">Tu cuenta</p>
        <h1 className="text-3xl">Mi cuenta</h1>
      </header>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-2 text-center">
            <h2 className="text-xl">Tu contraseña</h2>
            <p className="text-muted-foreground">
              Es opcional: siempre puedes entrar con un código por correo. Si prefieres una
              contraseña, créala o cámbiala aquí.
            </p>
          </div>
          <Suspense>
            <DynamicPasswordForm />
          </Suspense>
        </CardContent>
      </Card>
      <Link href="/app/compra" className={buttonVariants({ variant: "secondary", size: "lg" })}>
        Comprar un programa
      </Link>
      <Suspense>
        <Session />
      </Suspense>
    </main>
  );
}
