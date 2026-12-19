import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { DayExerciseForm, DayExerciseList } from "@/features/coach-admin/ui/day-exercise-forms";
import { isUuid, staffContentRepository } from "@/features/coach-admin/ui/staff-content";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = { title: "Equipo" };

type Params = PageProps<"/admin/programas/[programId]/rutinas/[templateId]/dias/[dayId]">["params"];

// The exercises of one routine day, in order, chosen from the catalog (docs/technical-spec.md §7).
async function DayEditor({ params }: { params: Params }) {
  await connection();
  const repository = await staffContentRepository();
  const { programId, templateId, dayId } = await params;
  const template = isUuid(templateId) ? await repository.getTemplate(templateId) : null;
  if (!template || template.programId !== programId) notFound();
  const day = template.days.find((candidate) => candidate.id === dayId);
  if (!day) notFound();
  const [rows, exercises, program] = await Promise.all([
    repository.listDayExercises(day.id),
    repository.listExercises(),
    repository.getProgramOutline(programId),
  ]);
  const catalog = exercises.map((exercise) => ({ value: exercise.id, label: exercise.name }));
  // The blocks using this routine, with their RPE range (the warning compares each exercise to them).
  const blocks = template.blocks.flatMap((mapping) => {
    const block = program?.blocks.find((candidate) => candidate.id === mapping.blockId);
    return block ? [{ position: block.position, weekOffset: mapping.weekOffset, rpeMin: block.rpeMin, rpeMax: block.rpeMax }] : [];
  });
  return (
    <>
      <Link href={`/admin/programas/${programId}/rutinas/${template.id}`} className="text-sm underline-offset-4 hover:underline">
        ← {template.title}
      </Link>
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">
          Día {day.dayIndex}, semanas {day.weekFrom} a {day.weekTo}
        </p>
        <h1 className="text-3xl">{day.title}</h1>
      </div>
      <section className="flex flex-col gap-3">
        <h2 className="text-xl">Ejercicios</h2>
        <DayExerciseList
          templateId={template.id}
          dayId={day.id}
          catalog={catalog}
          rows={rows}
          context={{ weekFrom: day.weekFrom, weekTo: day.weekTo, blocks, weeksPerBlock: program?.weeksPerBlock ?? 4 }}
        />
      </section>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <h2 className="text-xl">Agregar ejercicio</h2>
          {catalog.length === 0 ? (
            <p className="text-muted-foreground">
              El catálogo está vacío. Crea ejercicios en{" "}
              <Link href="/admin/ejercicios" className="underline underline-offset-4">
                Ejercicios
              </Link>
              .
            </p>
          ) : (
            // Keyed by the row count so the form starts empty again after an exercise is added.
            <DayExerciseForm key={rows.length} templateId={template.id} dayId={day.id} catalog={catalog} />
          )}
        </CardContent>
      </Card>
    </>
  );
}

export default function DayPage({ params }: { params: Params }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10">
      <Suspense>
        <DayEditor params={params} />
      </Suspense>
    </main>
  );
}
