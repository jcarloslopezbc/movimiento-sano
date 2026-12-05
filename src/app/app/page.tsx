import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { CheckInPrompt } from "@/features/check-ins/ui/check-in-prompt";
import { signOutAction } from "@/features/auth/ui/actions";
import { requireOnboarded } from "@/features/onboarding/ui/require-onboarded";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";
import { loadToday } from "@/features/workout-session/ui/today-data";
import { SignOutButton } from "@/features/workout-session/ui/sign-out-button";
import { TodayView } from "@/features/workout-session/ui/today-view";
import { buttonVariants } from "@/shared/ui/primitives/button";

export const metadata: Metadata = {
  title: "Hoy",
};

// The student home is today's workout (odd/tasks/e5-workout-session.md S2). The proxy guarantees a
// session here; a student who owes the onboarding is sent there first (odd/tasks/e4-onboarding.md S1).
async function Today({ searchParams }: PageProps<"/app">) {
  // Per-request content: her enrollment, routine and today's date.
  await connection();
  await requireOnboarded();
  const { dia } = await searchParams;
  return <TodayView today={await loadToday(dia)} />;
}

// Who is signed in, for shared phones.
async function SignedInAs() {
  await connection();
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const email = typeof data?.claims.email === "string" ? data.claims.email : "";
  return (
    <p className="text-center text-sm text-muted-foreground">
      Entraste como <strong className="text-foreground">{email}</strong>.
    </p>
  );
}

export default function AppHome(props: PageProps<"/app">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 pb-10">
      <Suspense>
        <Today {...props} />
      </Suspense>
      <Suspense>
        <CheckInPrompt />
      </Suspense>
      <nav aria-label="Tu cuenta" className="flex flex-col gap-3">
        <Suspense>
          <SignedInAs />
        </Suspense>
        <Link href="/app/progreso" className={buttonVariants({ variant: "secondary", size: "lg" })}>
          Mi progreso
        </Link>
        <Link href="/app/biblioteca" className={buttonVariants({ variant: "secondary", size: "lg" })}>
          Biblioteca
        </Link>
        <Link href="/app/compra" className={buttonVariants({ variant: "secondary", size: "lg" })}>
          Comprar un programa
        </Link>
        <Link href="/app/cuenta" className={buttonVariants({ variant: "secondary", size: "lg" })}>
          Mi cuenta
        </Link>
        <SignOutButton signOut={signOutAction} />
      </nav>
    </main>
  );
}
