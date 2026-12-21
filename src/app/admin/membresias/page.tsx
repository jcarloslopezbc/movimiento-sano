import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { loadPlans } from "@/features/coach-admin/ui/membership-data";
import { PlanForm, PlanList } from "@/features/coach-admin/ui/membership-forms";
import { membershipsEnabled } from "@/shared/infrastructure/memberships-enabled";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = { title: "Equipo" };

// Membership plans and their creation (odd/tasks/e18-membership.md S1). Rendered only after the staff check.
async function Plans() {
  await connection();
  if (!membershipsEnabled()) notFound();
  const plans = await loadPlans();
  return (
    <>
      <section className="flex flex-col gap-3">
        <h1 className="text-3xl">Membresías</h1>
        <PlanList plans={plans} />
      </section>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <h2 className="text-xl">Nuevo plan</h2>
          <PlanForm />
        </CardContent>
      </Card>
    </>
  );
}

export default function MembershipsPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10">
      <Suspense>
        <Plans />
      </Suspense>
    </main>
  );
}
