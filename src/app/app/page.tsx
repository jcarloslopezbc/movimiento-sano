import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { CheckInPrompt } from "@/features/check-ins/ui/check-in-prompt";
import { loadHabitWeek } from "@/features/habits/ui/habit-data";
import { loadWelcome } from "@/features/welcome/ui/welcome-data";
import { WelcomeLink } from "@/features/welcome/ui/welcome-view";
import { HabitWeekCard } from "@/features/habits/ui/habit-week";
import { requireOnboarded } from "@/features/onboarding/ui/require-onboarded";
import { loadReviewLink } from "@/features/technique-review/ui/student-reviews-data";
import { ReviewLink } from "@/features/technique-review/ui/student-reviews-view";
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

// The program welcome, above the workout (odd/tasks/e14-wix-parity.md S2).
async function Welcome() {
  await connection();
  await requireOnboarded();
  const welcome = await loadWelcome();
  return welcome ? <WelcomeLink programTitle={welcome.programTitle} /> : null;
}

// Weekly habits under the workout (odd/tasks/e14-wix-parity.md S4).
async function Habits() {
  await connection();
  await requireOnboarded();
  const week = await loadHabitWeek();
  return week ? <HabitWeekCard week={week} /> : null;
}

// Paid technique reviews, while on sale or once she has one (odd/tasks/e15-technique-review.md S1).
async function Reviews() {
  await connection();
  await requireOnboarded();
  return (await loadReviewLink()) ? <ReviewLink /> : null;
}

export default function AppHome(props: PageProps<"/app">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 pb-10">
      <Suspense>
        <Welcome />
      </Suspense>
      <Suspense>
        <Today {...props} />
      </Suspense>
      <Suspense>
        <CheckInPrompt />
      </Suspense>
      <Suspense>
        <Habits />
      </Suspense>
      <Suspense>
        <Reviews />
      </Suspense>
    </main>
  );
}
