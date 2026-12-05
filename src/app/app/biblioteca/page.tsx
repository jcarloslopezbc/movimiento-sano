import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { loadLibrary } from "@/features/library/ui/library-data";
import { LibraryView } from "@/features/library/ui/library-view";
import { requireOnboarded } from "@/features/onboarding/ui/require-onboarded";

export const metadata: Metadata = {
  title: "Biblioteca",
};

async function Library() {
  // Per-request content: her enrollment and the library behind it.
  await connection();
  await requireOnboarded();
  return <LibraryView library={await loadLibrary()} />;
}

export default function LibraryPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 pb-10">
      <Suspense>
        <Library />
      </Suspense>
    </main>
  );
}
