import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { requireOnboarded } from "@/features/onboarding/ui/require-onboarded";
import { MarkWelcomeSeen } from "@/features/welcome/ui/mark-welcome-seen";
import { loadWelcome } from "@/features/welcome/ui/welcome-data";
import { WelcomeView } from "@/features/welcome/ui/welcome-view";

export const metadata: Metadata = { title: "Bienvenida" };

// The welcome of her program (odd/tasks/e14-wix-parity.md S2); without one she goes back to Today.
async function Welcome() {
  await connection();
  await requireOnboarded();
  const welcome = await loadWelcome();
  if (!welcome) redirect("/app");
  return (
    <>
      <WelcomeView welcome={welcome} />
      <MarkWelcomeSeen />
    </>
  );
}

export default function WelcomePage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 pt-6 pb-10">
      <Suspense>
        <Welcome />
      </Suspense>
    </main>
  );
}
