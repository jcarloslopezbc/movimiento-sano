import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { loadAlertSettings } from "@/features/coach-admin/ui/alert-data";
import { AlertSettingsForm } from "@/features/coach-admin/ui/alert-settings-form";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = { title: "Equipo" };

// Alert thresholds (odd/tasks/e7-check-ins.md S2). Rendered only after the staff check inside
// loadAlertSettings().
async function Settings() {
  await connection();
  const settings = await loadAlertSettings();
  return (
    <>
      <h1 className="text-3xl">Umbrales de alertas</h1>
      <p className="text-muted-foreground">La corrida diaria de las 7:00 (hora de CDMX) usa estos valores. Solo cuentan las inscripciones activas.</p>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <AlertSettingsForm settings={settings} />
        </CardContent>
      </Card>
    </>
  );
}

export default function AlertSettingsPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10">
      <Suspense>
        <Settings />
      </Suspense>
    </main>
  );
}
