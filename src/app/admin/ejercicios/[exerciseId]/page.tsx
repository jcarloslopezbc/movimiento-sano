import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { DeleteExerciseButton, ExerciseForm, ExerciseVideo } from "@/features/coach-admin/ui/exercise-forms";
import { EXERCISES_PATH, isUuid, staffContentRepository } from "@/features/coach-admin/ui/staff-content";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = { title: "Equipo" };

type Params = PageProps<"/admin/ejercicios/[exerciseId]">["params"];

// One exercise of the catalog, with its demo video chosen from the Bunny library.
async function ExerciseEditor({ params }: { params: Params }) {
  await connection();
  const repository = await staffContentRepository();
  const { exerciseId } = await params;
  const exercise = isUuid(exerciseId) ? await repository.getExercise(exerciseId) : null;
  if (!exercise) notFound();
  const categories = (await repository.listLibraryCategories()).sort((a, b) => a.position - b.position);
  return (
    <>
      <h1 className="text-3xl">{exercise.name}</h1>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <ExerciseForm exercise={exercise} categories={categories} />
          <ExerciseVideo exercise={exercise} />
          <DeleteExerciseButton exercise={exercise} />
        </CardContent>
      </Card>
    </>
  );
}

export default function ExercisePage({ params }: { params: Params }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10">
      <Link href={EXERCISES_PATH} className="text-sm underline-offset-4 hover:underline">
        ← Ejercicios
      </Link>
      <Suspense>
        <ExerciseEditor params={params} />
      </Suspense>
    </main>
  );
}
