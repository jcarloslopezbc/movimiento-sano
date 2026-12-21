import Link from "next/link";
import { Suspense } from "react";

import { CheckInReminder } from "@/features/next-week/ui/check-in-reminder";

import { isWeekDone, NextWeekCard } from "@/features/next-week/ui/next-week-card";

import { formatLongDate } from "@/shared/domain/long-date";
import { buttonVariants } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

import { FinishedCard } from "./finished-card";
import { OfflineSyncProvider } from "./offline-sync";
import type { TodayScreen } from "./today-data";
import { TodayDays } from "./today-days-view";
import { TodaySnapshotWriter } from "./today-snapshot-writer";
import { ProgramsLink } from "./workout-screen";

// The Today screen (odd/tasks/e5-workout-session.md S1-S3): her workout, or why there is none.

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 text-center">
        <h1 className="text-3xl">{title}</h1>
        {children}
      </CardContent>
    </Card>
  );
}

const VERSION_NAMES = { gym: "de gimnasio", home: "en casa" } as const;

// Her version is not published (odd/tasks/e27-strength-launch.md S6): the other one is shown, and she is told.
function unpublishedVersionNotice(unpublished: "gym" | "home"): string {
  const other = unpublished === "gym" ? "home" : "gym";
  return `La versión ${VERSION_NAMES[unpublished]} todavía no está publicada. Mientras tanto puedes entrenar la versión ${VERSION_NAMES[other]}.`;
}

// `welcomeLink`: the way back to her program welcome, shown next to the program name.
// `showPrograms`: the "Mis programas" links, only while memberships are on (src/shared/infrastructure/memberships-enabled.ts).
export function TodayView({ today, welcomeLink, showPrograms = true }: { today: TodayScreen; welcomeLink?: React.ReactNode; showPrograms?: boolean }) {
  const programsLink = showPrograms ? <ProgramsLink /> : null;
  switch (today.status) {
    case "no_enrollment":
      return (
        <Message title="Aún no tienes un programa">
          <p className="text-muted-foreground">Elige tu programa para empezar a entrenar.</p>
          <Link href="/app/compra" className={buttonVariants({ size: "lg" })}>
            Comprar un programa
          </Link>
          {showPrograms ? (
            <Link href="/app/programas" className={buttonVariants({ size: "lg", variant: "secondary" })}>
              Mis programas
            </Link>
          ) : null}
        </Message>
      );
    case "not_started":
      return (
        <Message title={today.programTitle}>
          <p className="text-muted-foreground">Tu programa empieza el {formatLongDate(today.startsOn)}.</p>
          {programsLink}
        </Message>
      );
    case "no_onboarding":
      return (
        <Message title="Cuéntanos de ti">
          <Link href="/app/onboarding" className={buttonVariants({ size: "lg" })}>
            Contestar el cuestionario
          </Link>
        </Message>
      );
    case "no_routine":
      return (
        <Message title="Tu rutina se está preparando">
          <p className="text-muted-foreground">
            {today.programTitle}, bloque {today.blockPosition}
            {today.blockTitle ? `: ${today.blockTitle}` : ""}. En cuanto tu coach la publique la verás aquí.
          </p>
          {programsLink}
        </Message>
      );
    case "week_soon":
      return (
        <Message title={`La semana ${today.weekInBlock} se abre pronto.`}>
          <p className="text-muted-foreground">
            {today.programTitle}, bloque {today.blockPosition}
            {today.blockTitle ? `: ${today.blockTitle}` : ""}. Tu coach la publicará en cuanto esté lista y la verás aquí.
          </p>
          {programsLink}
        </Message>
      );
    case "ready": {
      // The next-week button (odd/tasks/e21-week-by-completion.md S3): above the workout once the week
      // is done, so it is the first thing she sees; below it while days are pending.
      const { shown } = today;
      // A finished program has no next week to move to (odd/tasks/e27-strength-launch.md S7).
      const weekDone = !shown.finished && isWeekDone(shown.days, shown.completedDays);
      return (
        <OfflineSyncProvider userId={shown.userId}>
          <TodaySnapshotWriter userId={shown.userId} environment={today.environment} pages={today.week} />
          {weekDone ? (
            <NextWeekCard
              weekDone
              reminder={
                <Suspense fallback={null}>
                  <CheckInReminder />
                </Suspense>
              }
            />
          ) : null}
          {shown.finished ? <FinishedCard finished={shown.finished} programTitle={shown.programTitle} /> : null}
          {shown.unpublishedVersion ? (
            <p role="status" className="rounded-lg bg-muted px-4 py-3 text-sm">
              {unpublishedVersionNotice(shown.unpublishedVersion)}
            </p>
          ) : null}
          <TodayDays shown={shown} week={today.week} welcomeLink={welcomeLink} programsLink={programsLink} />
          {weekDone || shown.finished ? null : <NextWeekCard weekDone={false} />}
        </OfflineSyncProvider>
      );
    }
  }
}
