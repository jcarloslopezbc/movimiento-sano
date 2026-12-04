import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { signOutAction } from "@/features/auth/ui/actions";
import { requireOnboarded } from "@/features/onboarding/ui/require-onboarded";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";
import { Button, buttonVariants } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = {
  title: "Tu Guía Anual",
};

// Placeholder for the student home (E5: today screen). The proxy guarantees a session here; a
// student who owes the onboarding is sent there first (odd/tasks/e4-onboarding.md S1).
async function Greeting() {
  // Per-request content: Supabase reads the clock to validate the session.
  await connection();
  await requireOnboarded();
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const email = typeof data?.claims.email === "string" ? data.claims.email : "";
  return (
    <p className="text-muted-foreground">
      Entraste como <strong className="text-foreground">{email}</strong>.
    </p>
  );
}

export default function AppHome() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-10">
      <Card className="w-full max-w-sm">
        <CardContent className="flex flex-col gap-4 text-center">
          <p className="eyebrow">Hola</p>
          <h1 className="text-3xl">Tu Guía Anual</h1>
          <Suspense>
            <Greeting />
          </Suspense>
          <p className="text-muted-foreground">
            Pronto verás aquí tu entrenamiento de hoy.
          </p>
          <Link href="/app/compra" className={buttonVariants({ size: "lg" })}>
            Comprar un programa
          </Link>
          <Link href="/app/cuenta" className={buttonVariants({ variant: "secondary", size: "lg" })}>
            Mi cuenta
          </Link>
          <form action={signOutAction}>
            <Button type="submit" variant="outline" size="lg" className="w-full">
              Cerrar sesión
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
