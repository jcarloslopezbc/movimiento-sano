import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { loadNextWeek } from "@/features/next-week/ui/next-week-data";
import { NextWeekForm } from "@/features/next-week/ui/next-week-form";
import { requireOnboarded } from "@/features/onboarding/ui/require-onboarded";
import { buttonVariants } from "@/shared/ui/primitives/button";

export const metadata: Metadata = {
  title: "Siguiente semana",
};

// The student moves to her next week when she decides (odd/tasks/e21-week-by-completion.md S3-S6).
async function NextWeek() {
  // Per-request content: her position, week and check-in.
  await connection();
  await requireOnboarded();
  const page = await loadNextWeek();
  if (page.status !== "ready") redirect("/app");
  if (!page.to) {
    return (
      <>
        <h1 className="font-display text-2xl font-bold">Terminaste tus semanas</h1>
        <p className="text-muted-foreground">
          Completaste la última semana de los bloques que compraste. Para seguir, compra el siguiente bloque de tu programa.
        </p>
        {page.askCheckIn ? (
          <Link href="/app/check-in" className={buttonVariants({ size: "lg", variant: "secondary" })}>
            {page.monthly ? "Hacer el cierre del mes" : "Hacer mi check-in"}
          </Link>
        ) : null}
        <Link href="/app/programas" className={buttonVariants({ size: "lg" })}>
          Mis programas
        </Link>
        <Link href="/app" className={buttonVariants({ size: "lg", variant: "ghost" })}>
          Volver a Hoy
        </Link>
      </>
    );
  }
  const newBlock = page.to.blockPosition !== page.from.blockPosition;
  return (
    <>
      <header className="flex flex-col gap-1">
        <p className="text-sm font-bold tracking-wide text-primary uppercase">
          Bloque {page.from.blockPosition} · Semana {page.from.weekInBlock}
        </p>
        <h1 className="font-display text-2xl font-bold">
          {newBlock ? `Pasar al bloque ${page.to.blockPosition}` : `Pasar a la semana ${page.to.weekInBlock}`}
        </h1>
      </header>
      <NextWeekForm from={page.from} missingDays={page.missingDays} askCheckIn={page.askCheckIn} monthly={page.monthly} />
    </>
  );
}

export default function NextWeekPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 pb-10">
      <Suspense>
        <NextWeek />
      </Suspense>
    </main>
  );
}
