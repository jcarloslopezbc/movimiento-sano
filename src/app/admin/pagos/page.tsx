import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { loadPaymentsPage } from "@/features/coach-admin/ui/payment-data";
import { PendingTransfers, RecentPayments, TransferSettingsForm } from "@/features/coach-admin/ui/payment-forms";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = { title: "Equipo" };

// Transfer details, pending transfers and recent payments (odd/tasks/e3-payments.md S4, S8).
// Rendered only after the staff check inside loadPaymentsPage().
async function Payments() {
  await connection();
  const { settings, pending, recent } = await loadPaymentsPage();
  return (
    <>
      <h1 className="text-3xl">Pagos</h1>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <h2 className="text-xl">Datos de transferencia</h2>
          <TransferSettingsForm settings={settings} />
        </CardContent>
      </Card>
      <section className="flex flex-col gap-3">
        <h2 className="text-xl">Transferencias pendientes</h2>
        <PendingTransfers payments={pending} />
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-xl">Pagos recientes</h2>
        <RecentPayments payments={recent} />
      </section>
    </>
  );
}

export default function PaymentsPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10">
      <Link href="/admin" className="text-sm underline-offset-4 hover:underline">
        ← Panel
      </Link>
      <Suspense>
        <Payments />
      </Suspense>
    </main>
  );
}
