import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { MyProgramsScreen } from "@/features/membership/ui/my-programs-screen";
import { membershipsEnabled } from "@/shared/infrastructure/memberships-enabled";

export const metadata: Metadata = {
  title: "Mis programas",
};

// Hidden while memberships are off (src/shared/infrastructure/memberships-enabled.ts), read per request,
// so it sits inside Suspense with the other per-request reads: the not-found screen streams in.
async function MyPrograms() {
  await connection();
  if (!membershipsEnabled()) notFound();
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

export default function MyProgramsPage() {
  return (
    <Suspense>
      <MyPrograms />
    </Suspense>
  );
}
