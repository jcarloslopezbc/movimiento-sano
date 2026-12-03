import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { LibraryList, NewLibraryItemForm } from "@/features/coach-admin/ui/library-forms";
import { staffContentRepository } from "@/features/coach-admin/ui/staff-content";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = { title: "Equipo" };

// The video library by category, in its order, and new items (docs/technical-spec.md §7).
// Rendered only after the staff check.
async function Library() {
  await connection();
  const repository = await staffContentRepository();
  const items = await repository.listLibraryItems();
  return (
    <>
      <h1 className="text-3xl">Biblioteca</h1>
      <LibraryList items={items} />
      <Card>
        <CardContent className="flex flex-col gap-4">
          <h2 className="text-xl">Nuevo video</h2>
          <NewLibraryItemForm />
        </CardContent>
      </Card>
    </>
  );
}

export default function LibraryPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10">
      <Link href="/admin" className="text-sm underline-offset-4 hover:underline">
        ← Panel
      </Link>
      <Suspense>
        <Library />
      </Suspense>
    </main>
  );
}
