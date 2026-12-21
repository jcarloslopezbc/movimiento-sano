import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { loadPlan } from "@/features/coach-admin/ui/membership-data";
import { DeletePlanButton, PlanForm, PlanPricesForm, PlanProgramsForm } from "@/features/coach-admin/ui/membership-forms";
import { isUuid } from "@/features/coach-admin/ui/staff-content";
import { membershipsEnabled } from "@/shared/infrastructure/memberships-enabled";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = { title: "Equipo" };

// One plan: its data, the programs it includes and its prices (odd/tasks/e18-membership.md S1, S2).
async function PlanEditor({ params }: { params: PageProps<"/admin/membresias/[planId]">["params"] }) {
  await connection();
  if (!membershipsEnabled()) notFound();
  const { planId } = await params;
  const loaded = isUuid(planId) ? await loadPlan(planId) : null;
  if (!loaded) notFound();
  const { plan, programs } = loaded;
  return (
    <>
      <h1 className="text-3xl">{plan.title}</h1>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <PlanForm plan={plan} />
          <DeletePlanButton planId={plan.id} title={plan.title} />
        </CardContent>
      </Card>
      <section className="flex flex-col gap-3" aria-labelledby="programas">
        <h2 id="programas" className="text-xl">
          Programas incluidos
        </h2>
        <p className="text-sm text-muted-foreground">La alumna con este plan vigente puede empezar cualquiera de los que marques.</p>
        <Card>
          <CardContent>
            <PlanProgramsForm planId={plan.id} programs={programs} selected={plan.programIds} />
          </CardContent>
        </Card>
      </section>
      <section className="flex flex-col gap-3" aria-labelledby="precios">
        <h2 id="precios" className="text-xl">
          Precios
        </h2>
        <p className="text-sm text-muted-foreground">Un precio por periodo y forma de pago, de $10 MXN en adelante. Déjalo vacío para no vender así.</p>
        <Card>
          <CardContent>
            <PlanPricesForm planId={plan.id} prices={plan.prices} />
          </CardContent>
        </Card>
      </section>
    </>
  );
}

export default function PlanPage(props: PageProps<"/admin/membresias/[planId]">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10">
      <Link href="/admin/membresias" className="text-sm underline-offset-4 hover:underline">
        ← Membresías
      </Link>
      <Suspense>
        <PlanEditor params={props.params} />
      </Suspense>
    </main>
  );
}
