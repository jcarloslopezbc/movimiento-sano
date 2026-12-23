import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { loadHabitWeek } from "@/features/habits/ui/habit-data";
import { EnableNotifications } from "@/features/notifications/ui/enable-notifications";
import { loadWelcome } from "@/features/welcome/ui/welcome-data";
import { WelcomeHeaderLink, WelcomeLink } from "@/features/welcome/ui/welcome-view";
import { HabitWeekCard } from "@/features/habits/ui/habit-week";
import { loadMembershipPrograms } from "@/features/membership/ui/my-programs-data";
import { StartProgramView } from "@/features/membership/ui/start-program-view";
import { requireOnboarded } from "@/features/onboarding/ui/require-onboarded";
import { loadReviewLink } from "@/features/technique-review/ui/student-reviews-data";
import { ReviewLink } from "@/features/technique-review/ui/student-reviews-view";
import { membershipsEnabled } from "@/shared/infrastructure/memberships-enabled";
import { readWebPushEnv } from "@/features/notifications/infrastructure/web-push-sender";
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
  const today = await loadToday(dia, modo);
  // A member who has not started a program starts one of her membership here (odd/tasks/e18-membership.md S8).
  // If her memberships cannot be read, Today falls back to its usual no-program state instead of failing.
  const memberships = membershipsEnabled();
  if (memberships && today.status === "no_enrollment") {
    const programs = await loadMembershipPrograms().catch((error: unknown) => {
      console.error("Could not read her membership programs for Today", error);
      return [];
    });
    if (programs.length > 0) return <StartProgramView programs={programs} />;
  }
  return (
    <TodayView
      today={today}
      showPrograms={memberships}
      welcomeLink={
        <Suspense fallback={null}>
          <WelcomeInHeader />
        </Suspense>
      }
    />
  );
}

// Activating notices on this phone (push-notifications T3): above the fold, before the welcome
// and her workout, only while the card has something for her to do there (T10, L9): it renders
// nothing once granted (no empty gap, no reload) and the account screen keeps every other state.
// The VAPID public key is read here, per request; without keys Today renders nothing.
async function EnableNotices() {
  await connection();
  await requireOnboarded();
  return <EnableNotifications placement="today" publicKey={readWebPushEnv()?.publicKey ?? null} />;
}

// The program welcome, above the workout (odd/tasks/e14-wix-parity.md S2) while she has not opened it
// or it changed since (odd/tasks/e23-welcome-unread.md S1, S4).
async function Welcome() {
  await connection();
  await requireOnboarded();
  const welcome = await loadWelcome();
  return welcome && welcome.status !== "seen" ? <WelcomeLink programTitle={welcome.programTitle} status={welcome.status} /> : null;
}

// The discreet way back to the welcome, next to the program name in Today's header (S2).
async function WelcomeInHeader() {
  const welcome = await loadWelcome();
  return welcome ? <WelcomeHeaderLink /> : null;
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

// Shown while Today's sections load, with roughly the height of the workout card.
function TodaySkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-6">
      <div className="h-12 animate-pulse rounded-2xl bg-muted" />
      <div className="h-[28rem] animate-pulse rounded-2xl bg-muted" />
    </div>
  );
}

// One boundary: the sections appear together and in order. With one boundary each, the faster
// habits and reviews cards painted first and the workout then pushed them down (layout shift).
export default function AppHome(props: PageProps<"/app">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 pb-10">
      <Suspense fallback={<TodaySkeleton />}>
        <EnableNotices />
        <Welcome />
        <Today {...props} />
        <Habits />
        <Reviews />
      </Suspense>
    </main>
  );
}
