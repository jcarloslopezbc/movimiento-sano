import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { staffBroadcastRepository } from "@/features/broadcast/infrastructure/server-broadcast";
import type { AudienceNames } from "@/features/broadcast/domain/broadcast";
import { Composer } from "@/features/broadcast/ui/composer";
import { BroadcastsHistory } from "@/features/broadcast/ui/broadcasts-history";

export const metadata: Metadata = {
  title: "Mensajes",
};

// The dashboard messages (push-notifications T9b: S3): the staff composer and her history. The
// repository carries the staff check (requireStaff inside this Suspense boundary redirects a
// student to the app before anything renders), and every read rides her session client.
async function MensajesScreen() {
  await connection();
  const repository = await staffBroadcastRepository();
  const [rows, programs] = await Promise.all([repository.list(), repository.programs()]);
  // The history names its audience: program titles and the display name (or email) of each
  // student audience, resolved here so the labels never show a raw id.
  const names: AudienceNames = {
    programTitles: new Map(programs.map((program) => [program.id, program.title])),
    studentNames: await repository.studentNames(
      rows.flatMap((row) => (row.audience.kind === "student" ? [row.audience.user_id] : [])),
    ),
  };
  return (
    <>
      <header className="flex flex-col gap-1">
        <p className="eyebrow">Avisos a tus alumnas</p>
        <h1 className="text-3xl">Mensajes</h1>
      </header>
      <Composer programs={programs} />
      <BroadcastsHistory rows={rows} names={names} />
    </>
  );
}

export default function AdminMensajesPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 pb-10 pt-10">
      <Suspense>
        <MensajesScreen />
      </Suspense>
    </main>
  );
}
