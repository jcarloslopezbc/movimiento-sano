import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { CategoryManager } from "@/features/coach-admin/ui/library-category-forms";
import { LibraryList, NewLibraryItemForm } from "@/features/coach-admin/ui/library-forms";
import { staffContentRepository } from "@/features/coach-admin/ui/staff-content";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = { title: "Equipo" };

// The library categories, the library by category in its order (videos, then exercises) and new items (docs/technical-spec.md §7).
// Rendered only after the staff check.
async function Library() {
  await connection();
  const repository = await staffContentRepository();
  const [categories, items, exercises, exerciseLinks] = await Promise.all([
    repository.listLibraryCategories(),
    repository.listLibraryItems(),
    repository.listExercises(),
    repository.listLibraryExercises(),
  ]);
  const ordered = [...categories].sort((a, b) => a.position - b.position);
  return (
    <>
      <h1 className="text-3xl">Biblioteca</h1>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <h2 className="text-xl">Categorías</h2>
          <CategoryManager categories={ordered} />
        </CardContent>
      </Card>
      <LibraryList categories={ordered} items={items} exercises={exercises} exerciseLinks={exerciseLinks} />
      <Card>
        <CardContent className="flex flex-col gap-4">
          <h2 className="text-xl">Nuevo video</h2>
          <NewLibraryItemForm categories={ordered} />
        </CardContent>
      </Card>
    </>
  );
}

export default function LibraryPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10">
      <Suspense>
        <Library />
      </Suspense>
    </main>
  );
}
