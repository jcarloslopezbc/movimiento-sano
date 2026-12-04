import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { DraftNotice, HealthDisclaimer } from "@/features/onboarding/ui/legal-texts";
import { OnboardingForm } from "@/features/onboarding/ui/onboarding-form";
import { isOnboardingDue } from "@/features/onboarding/ui/require-onboarded";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = {
  title: "Cuéntanos de ti",
};

// The questionnaire after her first purchase (odd/tasks/e4-onboarding.md S1, S2). Anyone who
// does not owe it (already answered, no enrollment yet, staff) goes to the app home.
async function Questionnaire() {
  await connection();
  if (!(await isOnboardingDue())) {
    redirect("/app");
  }
  return <OnboardingForm disclaimer={<><DraftNotice /><HealthDisclaimer /></>} />;
}

export default function OnboardingPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-10">
      <Card className="w-full max-w-lg">
        <CardContent className="flex flex-col gap-6">
          <div className="flex flex-col gap-2 text-center">
            <p className="eyebrow">Bienvenida</p>
            <h1 className="text-3xl">Cuéntanos de ti</h1>
            <p className="text-muted-foreground">
              Con tus respuestas adaptamos tu entrenamiento. Solo te lo preguntamos una vez.
            </p>
          </div>
          <Suspense>
            <Questionnaire />
          </Suspense>
        </CardContent>
      </Card>
    </main>
  );
}
