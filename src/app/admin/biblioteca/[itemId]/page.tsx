import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { DeleteLibraryItemButton, LibraryItemForm, LibraryItemVideo } from "@/features/coach-admin/ui/library-forms";
import { isUuid, LIBRARY_PATH, staffContentRepository } from "@/features/coach-admin/ui/staff-content";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = { title: "Equipo" };

type Params = PageProps<"/admin/biblioteca/[itemId]">["params"];

// One library item: its data and its video, chosen from the Bunny library.
async function LibraryItemEditor({ params }: { params: Params }) {
  await connection();
  const repository = await staffContentRepository();
  const { itemId } = await params;
  const item = isUuid(itemId) ? await repository.getLibraryItem(itemId) : null;
  if (!item) notFound();
  const categories = (await repository.listLibraryCategories()).sort((a, b) => a.position - b.position);
  const names = categories.filter((category) => item.categories.some((link) => link.categoryId === category.id)).map((category) => category.name);
  return (
    <>
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">{names.join(" · ")}</p>
        <h1 className="text-3xl">{item.video.title}</h1>
      </div>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <LibraryItemVideo item={item} />
          <LibraryItemForm item={item} categories={categories} />
          <DeleteLibraryItemButton item={item} />
        </CardContent>
      </Card>
    </>
  );
}

export default function LibraryItemPage({ params }: { params: Params }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10">
      <Link href={LIBRARY_PATH} className="text-sm underline-offset-4 hover:underline">
        ← Biblioteca
      </Link>
      <Suspense>
        <LibraryItemEditor params={params} />
      </Suspense>
    </main>
  );
}
