import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { loadMembershipPayments } from "@/features/coach-admin/ui/membership-data";
import { PendingMembershipTransfers, RecentMembershipPayments } from "@/features/coach-admin/ui/membership-payment-forms";
import { loadPaymentsPage } from "@/features/coach-admin/ui/payment-data";
import { PendingTransfers, RecentPayments, TransferSettingsForm } from "@/features/coach-admin/ui/payment-forms";
import { membershipsEnabled } from "@/shared/infrastructure/memberships-enabled";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = { title: "Equipo" };

// Transfer details, pending transfers and recent payments (odd/tasks/e3-payments.md S4, S8).
// Rendered only after the staff check inside loadPaymentsPage().
async function Payments() {
  await connection();
  // Hidden memberships (src/shared/infrastructure/memberships-enabled.ts): staff still see every past
  // membership payment, but get no pending-transfer forms to act on.
  const memberships = membershipsEnabled();
  const [{ settings, pending, recent }, membership] = await Promise.all([loadPaymentsPage(), loadMembershipPayments()]);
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
      {memberships ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl">Transferencias de membresía pendientes</h2>
          <PendingMembershipTransfers payments={membership.pending} />
        </section>
      ) : null}
      {memberships || membership.recent.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl">Pagos de membresía recientes</h2>
          <RecentMembershipPayments payments={membership.recent} />
        </section>
      ) : null}
    </>
  );
}

export default function PaymentsPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10">
      <Suspense>
        <Payments />
      </Suspense>
    </main>
  );
}
