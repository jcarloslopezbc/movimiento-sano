import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { ExerciseForm } from "@/features/coach-admin/ui/exercise-forms";
import { EXERCISES_PATH, staffContentRepository } from "@/features/coach-admin/ui/staff-content";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = { title: "Equipo" };

// Exercise catalog and creation (docs/technical-spec.md §7). Rendered only after the staff check.
async function Exercises() {
  await connection();
  const repository = await staffContentRepository();
  const [exercises, categories] = await Promise.all([repository.listExercises(), repository.listLibraryCategories()]);
  const ordered = categories.sort((a, b) => a.position - b.position);
  return (
    <>
      <section className="flex flex-col gap-3">
        <h1 className="text-3xl">Ejercicios</h1>
        {exercises.length === 0 ? (
          <p className="text-muted-foreground">Todavía no hay ejercicios.</p>
        ) : (
          <ul aria-label="Ejercicios" className="flex flex-col gap-2">
            {exercises.map((exercise) => (
              <li key={exercise.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg border border-border bg-card px-3 py-2">
                <Link href={`${EXERCISES_PATH}/${exercise.id}`} className="font-semibold underline-offset-4 hover:underline">
                  {exercise.name}
                </Link>
                <span className="text-sm text-muted-foreground">
                  {[exercise.muscleGroups.join(", "), exercise.equipment.join(", ")].filter(Boolean).join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <h2 className="text-xl">Nuevo ejercicio</h2>
          <ExerciseForm categories={ordered} />
        </CardContent>
      </Card>
    </>
  );
}

export default function ExercisesPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10">
      <Suspense>
        <Exercises />
      </Suspense>
    </main>
  );
}
