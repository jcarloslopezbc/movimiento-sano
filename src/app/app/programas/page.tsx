import type { Metadata } from "next";
import { Suspense } from "react";

import { ProgramsTab } from "./programs-tab";

export const metadata: Metadata = {
  title: "Programas",
};

// The Programas tab, for every student. The per-request reads sit inside Suspense so the page shell prerenders.
export default function ProgramsPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-8 px-4 py-10">
      <header className="flex flex-col gap-1">
        <p className="eyebrow">Tu entrenamiento</p>
        <h1 className="text-3xl">Programas</h1>
      </header>
      <Suspense>
        <ProgramsTab />
      </Suspense>
    </main>
  );
}
