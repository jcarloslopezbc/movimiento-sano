import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { ENVIRONMENT_LABELS, LEVEL_LABELS } from "@/features/coach-admin/ui/labels";
import { BlockForm, BlockList, DeleteProgramButton, ProgramForm } from "@/features/coach-admin/ui/program-forms";
import { TemplateForm } from "@/features/coach-admin/ui/routine-forms";
import { OfferForm, OfferList } from "@/features/coach-admin/ui/sale-forms";
import { isUuid, staffContentRepository } from "@/features/coach-admin/ui/staff-content";
import { BLOCKS_PER_PROGRAM } from "@/features/program/domain/program";
import { loadProgramWelcome } from "@/features/welcome/ui/welcome-admin-data";
import { WelcomeEditor } from "@/features/welcome/ui/welcome-admin-forms";
import { periodCount } from "@/features/program/domain/sale";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = { title: "Equipo" };

// One program: its data, its blocks in order (drag-and-drop) and a form for the next block.
async function ProgramEditor({ params }: { params: PageProps<"/admin/programas/[programId]">["params"] }) {
  await connection();
  const repository = await staffContentRepository();
  const { programId } = await params;
  const program = isUuid(programId) ? await repository.getProgramOutline(programId) : null;
  if (!program) notFound();
  const [templates, offers, welcome] = await Promise.all([repository.listTemplates(program.id), repository.listOffers(program.id), loadProgramWelcome(program.id)]);
  const usedPositions = new Set(program.blocks.map((block) => block.position));
  const nextPosition = Array.from({ length: BLOCKS_PER_PROGRAM }, (_, index) => index + 1).find(
    (position) => !usedPositions.has(position),
  );
  return (
    <>
      <h1 className="text-3xl">{program.title}</h1>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <ProgramForm program={program} />
          <DeleteProgramButton programId={program.id} title={program.title} />
        </CardContent>
      </Card>
      <section className="flex flex-col gap-3" aria-labelledby="bienvenida">
        <h2 id="bienvenida" className="text-xl">
          Bienvenida
        </h2>
        <p className="text-sm text-muted-foreground">Lo primero que ven tus alumnas al empezar el programa: un video, un texto y lo que necesitan para entrenar.</p>
        <Card>
          <CardContent>
            <WelcomeEditor programId={program.id} welcome={welcome} />
          </CardContent>
        </Card>
      </section>
      <section className="flex flex-col gap-3" aria-labelledby="venta">
        <h2 id="venta" className="text-xl">
          Venta
        </h2>
        <p className="text-sm text-muted-foreground">
          {program.monthsPerPeriod} {program.monthsPerPeriod === 1 ? "mes" : "meses"} por periodo: {periodCount(program.monthsPerPeriod)} periodos en el año.
          Las compras van en orden, desde el periodo 1.
        </p>
        <OfferList programId={program.id} monthsPerPeriod={program.monthsPerPeriod} offers={offers} />
        <Card>
          <CardContent className="flex flex-col gap-4">
            <h3 className="text-lg">Nueva oferta</h3>
            {/* Keyed by the offer count so the form starts empty again after an offer is added. */}
            <OfferForm key={offers.length} programId={program.id} monthsPerPeriod={program.monthsPerPeriod} />
          </CardContent>
        </Card>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-xl">Bloques</h2>
        <BlockList programId={program.id} blocks={program.blocks} />
      </section>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <h2 className="text-xl">Nuevo bloque</h2>
          {nextPosition ? (
            // Keyed so the form remounts with the new default after a block is added elsewhere.
            <BlockForm key={nextPosition} programId={program.id} nextPosition={nextPosition} />
          ) : (
            <p className="text-muted-foreground">El programa ya tiene sus {BLOCKS_PER_PROGRAM} bloques.</p>
          )}
        </CardContent>
      </Card>
      <section className="flex flex-col gap-3">
        <h2 className="text-xl">Rutinas</h2>
        {templates.length === 0 ? (
          <p className="text-muted-foreground">Este programa todavía no tiene rutinas.</p>
        ) : (
          <ul aria-label="Rutinas" className="flex flex-col gap-2">
            {templates.map((template) => (
              <li key={template.id} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2">
                <Link href={`/admin/programas/${program.id}/rutinas/${template.id}`} className="font-semibold underline-offset-4 hover:underline">
                  {template.title}
                </Link>
                <span className="text-sm text-muted-foreground">
                  {ENVIRONMENT_LABELS[template.environment]} · {LEVEL_LABELS[template.level]} · {template.coverWeeks} semanas
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <h2 className="text-xl">Nueva rutina</h2>
          <TemplateForm programId={program.id} />
        </CardContent>
      </Card>
    </>
  );
}

export default function ProgramPage(props: PageProps<"/admin/programas/[programId]">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10">
      <Link href="/admin/programas" className="text-sm underline-offset-4 hover:underline">
        ← Programas
      </Link>
      <Suspense>
        <ProgramEditor params={props.params} />
      </Suspense>
    </main>
  );
}
