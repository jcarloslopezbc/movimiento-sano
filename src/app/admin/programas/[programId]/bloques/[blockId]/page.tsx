import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { BlockForm, DeleteBlockButton, WeekForm } from "@/features/coach-admin/ui/program-forms";
import { isUuid, staffContentRepository } from "@/features/coach-admin/ui/staff-content";
import { WEEKS_PER_BLOCK } from "@/features/program/domain/program";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = { title: "Equipo" };

type Params = PageProps<"/admin/programas/[programId]/bloques/[blockId]">["params"];

// One block: its copy and intensity, and the focus of each of its 4 weeks.
async function BlockEditor({ params }: { params: Params }) {
  await connection();
  const repository = await staffContentRepository();
  const { programId, blockId } = await params;
  const program = isUuid(programId) ? await repository.getProgramOutline(programId) : null;
  const block = program?.blocks.find((candidate) => candidate.id === blockId);
  if (!program || !block) notFound();
  return (
    <>
      <Link href={`/admin/programas/${program.id}`} className="text-sm underline-offset-4 hover:underline">
        ← {program.title}
      </Link>
      <h1 className="text-3xl">
        Bloque {block.position}: {block.title}
      </h1>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <BlockForm programId={program.id} block={block} />
          <DeleteBlockButton programId={program.id} block={block} />
        </CardContent>
      </Card>
      <section className="flex flex-col gap-4">
        <h2 className="text-xl">Semanas</h2>
        {Array.from({ length: WEEKS_PER_BLOCK }, (_, index) => index + 1).map((position) => (
          <Card key={position}>
            <CardContent>
              {/* Keyed by the week id: after a delete the form remounts empty, as a new week. */}
              <WeekForm
                key={block.weeks.find((week) => week.position === position)?.id ?? `new-${position}`}
                blockId={block.id}
                position={position}
                week={block.weeks.find((week) => week.position === position)}
              />
            </CardContent>
          </Card>
        ))}
      </section>
    </>
  );
}

export default function BlockPage(props: PageProps<"/admin/programas/[programId]/bloques/[blockId]">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10">
      <Suspense>
        <BlockEditor params={props.params} />
      </Suspense>
    </main>
  );
}
