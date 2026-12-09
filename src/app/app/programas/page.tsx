import type { Metadata } from "next";
import { Suspense } from "react";

import { MyProgramsScreen } from "@/features/membership/ui/my-programs-screen";

export const metadata: Metadata = {
  title: "Mis programas",
};

export default function MyProgramsPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex flex-col gap-1">
        <p className="eyebrow">Tu membresía</p>
        <h1 className="text-3xl">Mis programas</h1>
      </header>
      <Suspense>
        <MyProgramsScreen />
      </Suspense>
    </main>
  );
}
