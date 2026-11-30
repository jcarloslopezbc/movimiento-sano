import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { PROGRAM_KIND_LABELS } from "@/features/coach-admin/ui/labels";
import { ProgramForm } from "@/features/coach-admin/ui/program-forms";
import { staffContentRepository } from "@/features/coach-admin/ui/staff-content";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = { title: "Equipo" };

// Program list and creation (docs/technical-spec.md §7). Rendered only after the staff check.
async function Programs() {
  await connection();
  const repository = await staffContentRepository();
  const programs = await repository.listPrograms();
  return (
    <>
      <section className="flex flex-col gap-3">
        <h1 className="text-3xl">Programas</h1>
        {programs.length === 0 ? (
          <p className="text-muted-foreground">Todavía no hay programas.</p>
        ) : (
          <ul aria-label="Programas" className="flex flex-col gap-2">
            {programs.map((program) => (
              <li key={program.id} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2">
                <Link href={`/admin/programas/${program.id}`} className="font-semibold underline-offset-4 hover:underline">
                  {program.title}
                </Link>
                <span className="text-sm text-muted-foreground">
                  {PROGRAM_KIND_LABELS[program.kind]} · {program.isPublished ? "Publicado" : "Borrador"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <h2 className="text-xl">Nuevo programa</h2>
          <ProgramForm />
        </CardContent>
      </Card>
    </>
  );
}

export default function ProgramsPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10">
      <Link href="/admin" className="text-sm underline-offset-4 hover:underline">
        ← Panel
      </Link>
      <Suspense>
        <Programs />
      </Suspense>
    </main>
  );
}
