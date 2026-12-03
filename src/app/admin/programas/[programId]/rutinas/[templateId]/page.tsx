import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { BlockMappings, DayForm, DayVideo, DeleteTemplateButton, TemplateForm } from "@/features/coach-admin/ui/routine-forms";
import { isUuid, staffContentRepository } from "@/features/coach-admin/ui/staff-content";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = { title: "Equipo" };

type Params = PageProps<"/admin/programas/[programId]/rutinas/[templateId]">["params"];

// One routine: its data, its training days and the blocks that use it.
async function RoutineEditor({ params }: { params: Params }) {
  await connection();
  const repository = await staffContentRepository();
  const { programId, templateId } = await params;
  const template = isUuid(templateId) ? await repository.getTemplate(templateId) : null;
  if (!template || template.programId !== programId) notFound();
  const program = await repository.getProgramOutline(template.programId);
  if (!program) notFound();
  return (
    <>
      <Link href={`/admin/programas/${program.id}`} className="text-sm underline-offset-4 hover:underline">
        ← {program.title}
      </Link>
      <h1 className="text-3xl">{template.title}</h1>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <TemplateForm programId={program.id} template={template} />
          <DeleteTemplateButton programId={program.id} template={template} />
        </CardContent>
      </Card>
      <section className="flex flex-col gap-4">
        <h2 className="text-xl">Días</h2>
        {template.days.length === 0 ? <p className="text-muted-foreground">Esta rutina todavía no tiene días.</p> : null}
        {template.days.map((day) => {
          const label = `Día ${day.dayIndex}, semanas ${day.weekFrom} a ${day.weekTo}`;
          return (
            <Card key={day.id}>
              <CardContent className="flex flex-col gap-4">
                <DayForm templateId={template.id} day={day} label={label} />
                <DayVideo templateId={template.id} day={day} label={label} />
                <Link
                  href={`/admin/programas/${program.id}/rutinas/${template.id}/dias/${day.id}`}
                  className="self-start text-sm font-semibold underline-offset-4 hover:underline"
                >
                  Ejercicios del {label.charAt(0).toLowerCase()}{label.slice(1)}
                </Link>
              </CardContent>
            </Card>
          );
        })}
        <Card>
          <CardContent className="flex flex-col gap-3">
            <h3 className="text-lg">Nuevo día</h3>
            {/* Keyed by the day count so the form starts empty again after a day is added. */}
            <DayForm key={template.days.length} templateId={template.id} label="Nuevo día" />
          </CardContent>
        </Card>
      </section>
      <section className="flex flex-col gap-4">
        <h2 className="text-xl">Bloques</h2>
        <BlockMappings
          key={template.blocks.length}
          template={template}
          blocks={program.blocks.map(({ id, position, title }) => ({ id, position, title }))}
        />
      </section>
    </>
  );
}

export default function RoutinePage(props: PageProps<"/admin/programas/[programId]/rutinas/[templateId]">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10">
      <Suspense>
        <RoutineEditor params={props.params} />
      </Suspense>
    </main>
  );
}
