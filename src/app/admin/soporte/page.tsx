import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { loadSupportSettingsPage } from "@/features/support/ui/support-settings-data";
import { SupportSettingsForm } from "@/features/support/ui/support-settings-form";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = { title: "Soporte" };

// Support contact students see on their account screen (odd/tasks/e13-account-screen.md S8).
// Rendered only after the staff check inside loadSupportSettingsPage().
async function Support() {
  await connection();
  const contact = await loadSupportSettingsPage();
  return (
    <>
      <h1 className="text-3xl">Soporte</h1>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <h2 className="text-xl">Contacto de soporte</h2>
          <SupportSettingsForm contact={contact} />
        </CardContent>
      </Card>
    </>
  );
}

export default function SupportPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10">
      <Suspense>
        <Support />
      </Suspense>
    </main>
  );
}
