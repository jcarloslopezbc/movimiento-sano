import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { loadDiaries } from "@/features/coach-admin/ui/diary-data";
import { Badge } from "@/shared/ui/primitives/badge";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = { title: "Diario" };

const DATE = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "America/Mexico_City" });

// Session diaries of the students (odd/tasks/e14-wix-parity.md S3). Rendered only after the staff
// check inside loadDiaries().
async function Diaries() {
  await connection();
  const entries = await loadDiaries();
  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl">Diario de sesiones</h1>
        <p className="text-muted-foreground">Lo que tus alumnas escriben al terminar cada sesión: cómo se sintieron, qué tienen que mejorar y su RPE.</p>
      </header>
      {entries.length === 0 ? (
        <p className="text-muted-foreground">Todavía no hay diarios.</p>
      ) : (
        <ol aria-label="Diarios" className="flex flex-col gap-3">
          {entries.map((entry) => (
            <li key={entry.sessionId}>
              <Card>
                <CardContent className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-display font-bold">{entry.student}</p>
                    {entry.rpe !== null ? <Badge>RPE {entry.rpe}</Badge> : null}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {DATE.format(new Date(entry.completedAt))} · Bloque {entry.blockPosition} · Semana {entry.week} · Día {entry.dayIndex}: {entry.dayTitle}
                  </p>
                  {entry.feeling ? (
                    <p>
                      <span className="font-semibold">Cómo se sintió: </span>
                      {entry.feeling}
                    </p>
                  ) : null}
                  {entry.toImprove ? (
                    <p>
                      <span className="font-semibold">Qué mejorar: </span>
                      {entry.toImprove}
                    </p>
                  ) : null}
                </CardContent>
              </Card>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

export default function DiaryPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10">
      <Suspense>
        <Diaries />
      </Suspense>
    </main>
  );
}
