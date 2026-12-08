import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { CheckInPrompt } from "@/features/check-ins/ui/check-in-prompt";
import { requireOnboarded } from "@/features/onboarding/ui/require-onboarded";
import { loadToday } from "@/features/workout-session/ui/today-data";
import { TodayView } from "@/features/workout-session/ui/today-view";

export const metadata: Metadata = {
  title: "Hoy",
};

// The student home is today's workout (odd/tasks/e5-workout-session.md S2). The proxy guarantees a
// session here; a student who owes the onboarding is sent there first (odd/tasks/e4-onboarding.md S1).
async function Today({ searchParams }: PageProps<"/app">) {
  // Per-request content: her enrollment, routine and today's date.
  await connection();
  await requireOnboarded();
  const { dia, modo } = await searchParams;
  return <TodayView today={await loadToday(dia, modo)} />;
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
    </main>
  );
}
