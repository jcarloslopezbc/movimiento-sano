import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { DraftNotice, HealthDisclaimer } from "@/features/onboarding/ui/legal-texts";
import { OnboardingForm } from "@/features/onboarding/ui/onboarding-form";
import { OnboardingScreen } from "@/features/onboarding/ui/onboarding-screen";
import { canAnswerOnboarding } from "@/features/onboarding/ui/require-onboarded";

export const metadata: Metadata = {
  title: "Cuéntanos de ti",
};

// The questionnaire after her first purchase (odd/tasks/e4-onboarding.md S1, S2). Anyone who
// cannot answer it (already answered, no enrollment yet) goes to the app home. Staff are never
// sent here, but staff with an enrollment may answer it to test the student app.
async function Questionnaire() {
  await connection();
  if (!(await canAnswerOnboarding())) {
    redirect("/app");
  }
  return <OnboardingForm disclaimer={<><DraftNotice /><HealthDisclaimer /></>} />;
}

export default function OnboardingPage() {
  return (
    <OnboardingScreen>
      <Suspense>
        <Questionnaire />
      </Suspense>
    </OnboardingScreen>
  );
}
