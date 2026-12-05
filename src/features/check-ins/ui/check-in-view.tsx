import { CheckCircle2Icon } from "lucide-react";
import Link from "next/link";

import { Player } from "@/features/workout-session/ui/player";
import { buttonVariants } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

import { CheckInForm } from "./check-in-form";
import type { CheckInPage } from "./check-in-data";

type Ready = Extract<CheckInPage, { status: "ready" }>;

function BackToToday() {
  return (
    <Link href="/app" className={buttonVariants({ variant: "outline", size: "lg", className: "w-full" })}>
      Volver a Hoy
    </Link>
  );
}

// The check-in screen (odd/tasks/e7-check-ins.md S3), after the Stitch design "Check-in Semanal".
// `saved`: the thanks page with the suggested library video for the zones she reported.
export function CheckInView({ page, saved }: { page: CheckInPage; saved: boolean }) {
  if (page.status === "none") {
    return (
      <Card>
        <CardContent className="flex flex-col gap-3 text-center">
          <h1 className="text-3xl">Check-in semanal</h1>
          <p className="text-muted-foreground">Estará disponible cuando empiece tu semana de entrenamiento.</p>
          <BackToToday />
        </CardContent>
      </Card>
    );
  }
  const monthly = page.scopes.includes("month");
  if (saved && page.existing) return <Thanks page={page} />;
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1 pt-4">
        <p className="eyebrow">
          Bloque {page.blockPosition} · Semana {page.week}
        </p>
        <h1 className="text-[1.75rem]">{monthly ? "Check-in semanal y cierre del mes" : "Check-in semanal"}</h1>
        <p className="text-sm text-muted-foreground">
          {monthly ? "Es el último de este bloque: tus respuestas cierran también el mes. " : ""}Cuéntale a tu coach cómo te fue. Puedes editarlo durante esta semana.
        </p>
      </header>
      <CheckInForm existing={page.existing} monthly={monthly} />
      <BackToToday />
    </div>
  );
}

function Thanks({ page }: { page: Ready }) {
  return (
    <div className="flex flex-col gap-4 pt-4">
      <Card>
        <CardContent className="flex flex-col items-center gap-3 text-center">
          <CheckCircle2Icon aria-hidden="true" className="size-10 text-success-foreground" />
          <h1 className="text-3xl">¡Gracias por tu check-in!</h1>
          <p className="text-muted-foreground">Tu coach ya puede verlo. Puedes editarlo durante esta semana.</p>
        </CardContent>
      </Card>
      {page.suggested ? (
        <section aria-label="Video sugerido" className="flex flex-col gap-2">
          <h2 className="text-lg">Video sugerido para ti</h2>
          <p className="text-sm text-muted-foreground">Por las zonas que reportaste: {page.existing?.painZones.join(", ")}.</p>
          <Player video={page.suggested} lazy />
          <p className="text-sm font-semibold">{page.suggested.title}</p>
        </section>
      ) : null}
      <Link href="/app/check-in" className={buttonVariants({ variant: "outline", size: "lg", className: "w-full" })}>
        Editar mi check-in
      </Link>
      <BackToToday />
    </div>
  );
}
