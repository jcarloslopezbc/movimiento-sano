import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { BlockForm, BlockList, DeleteProgramButton, ProgramForm } from "@/features/coach-admin/ui/program-forms";
import { isUuid, staffContentRepository } from "@/features/coach-admin/ui/staff-content";
import { BLOCKS_PER_PROGRAM } from "@/features/program/domain/program";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = { title: "Equipo" };

// One program: its data, its blocks in order (drag-and-drop) and a form for the next block.
async function ProgramEditor({ params }: { params: PageProps<"/admin/programas/[programId]">["params"] }) {
  await connection();
  const repository = await staffContentRepository();
  const { programId } = await params;
  const program = isUuid(programId) ? await repository.getProgramOutline(programId) : null;
  if (!program) notFound();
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
