import Link from "next/link";

import { buttonVariants } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

import { MODE_BY_ENVIRONMENT } from "./modes";
import { OfflineSyncProvider } from "./offline-sync";
import type { TodayPage } from "./today-data";
import { TodaySnapshotWriter } from "./today-snapshot-writer";
import { ProgramsLink, WorkoutScreen } from "./workout-screen";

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

const DATE = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export function TodayView({ today }: { today: TodayPage }) {
  switch (today.status) {
    case "no_enrollment":
      return (
        <Message title="Aún no tienes un programa">
          <p className="text-muted-foreground">Elige tu programa para empezar a entrenar.</p>
          <Link href="/app/compra" className={buttonVariants({ size: "lg" })}>
            Comprar un programa
          </Link>
          <Link href="/app/programas" className={buttonVariants({ size: "lg", variant: "secondary" })}>
            Mis programas
          </Link>
        </Message>
      );
    case "not_started":
      return (
        <Message title={today.programTitle}>
          <p className="text-muted-foreground">Tu programa empieza el {DATE.format(new Date(`${today.startsOn}T00:00:00Z`))}.</p>
          <ProgramsLink />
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
          <ProgramsLink />
        </Message>
      );
    case "ready":
      return (
        <OfflineSyncProvider userId={today.userId}>
          <TodaySnapshotWriter userId={today.userId} modo={MODE_BY_ENVIRONMENT[today.environment]} />
          <WorkoutScreen today={today} />
        </OfflineSyncProvider>
      );
  }
}
