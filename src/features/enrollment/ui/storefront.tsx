import { connection } from "next/server";

import { accessToday } from "@/features/workout-session/domain/today";
import { membershipsEnabled } from "@/shared/infrastructure/memberships-enabled";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";
import { Card } from "@/shared/ui/primitives/card";

import { type MembershipPlanView, presentMembershipPlans } from "../domain/membership-offers";
import { createSupabaseEnrollmentRepository } from "../infrastructure/supabase-enrollment-repository";
import { MembershipPurchaseButton } from "./membership-purchase-button";
import { ProgramCard } from "./program-card";

// The programs on sale for her (Stitch "Compra y Periodos"): her blocks, then one card per offer
// with what it includes and its price on the right, and its own pay buttons.

// One membership plan: what it is, the programs it includes and its prices by period, each with
// its pay button (odd/tasks/e18-membership.md S8). The plan is not "bought" the way blocks are.
function PlanCard({ plan }: { plan: MembershipPlanView }) {
  return (
    <li>
      <Card className="gap-4 p-4">
        <div className="flex flex-col gap-0.5">
          <h3 className="text-base leading-snug">{plan.title}</h3>
          {plan.description ? <p className="text-sm text-muted-foreground">{plan.description}</p> : null}
          {plan.programTitles.length > 0 ? <p className="text-sm text-muted-foreground">Incluye {plan.programTitles.join(", ")}</p> : null}
        </div>
        {plan.periods.map((period) => (
          <div key={period.period} role="group" aria-label={`${plan.title}, ${period.label}`} className="flex flex-col gap-2">
            <h4 className="text-sm font-semibold">{period.label}</h4>
            <ul className="flex flex-col gap-3">
              {period.options.map((option) => (
                <li key={option.priceId} className="flex flex-col gap-2">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-sm text-muted-foreground">{option.label}</span>
                    <span className="font-display text-xl font-bold text-primary tabular-nums">{option.price}</span>
                  </div>
                  {option.renewal ? <p className="text-sm text-muted-foreground">{option.renewal}. Puedes cancelarla cuando quieras desde tu cuenta.</p> : null}
                  <MembershipPurchaseButton priceId={option.priceId} method={option.method} label={`${plan.title}, ${period.label}`} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </Card>
    </li>
  );
}

export async function Storefront() {
  // Per-request content: offers, her next block and her blocks depend on the signed-in student.
  await connection();
  const supabase = await createServerSupabase();
  // /app requires a session (src/proxy.ts), so the claims carry her id.
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub ?? "";
  const { programs, transfersEnabled, plans } = await createSupabaseEnrollmentRepository(supabase).readStorefront(userId);
  // Hidden memberships (src/shared/infrastructure/memberships-enabled.ts): no plans, no membership buttons.
  // A program with nothing on sale and no enrollment of hers has nothing to show.
  const visible = programs.filter((program) => program.offers.length > 0 || program.outline.length > 0);

  const today = accessToday();
  const memberships = membershipsEnabled() ? presentMembershipPlans(plans, { transfersEnabled }) : [];

  if (visible.length === 0 && memberships.length === 0) return <p className="text-center text-muted-foreground">Por ahora no hay programas a la venta.</p>;
  return (
    <>
      {memberships.length > 0 ? (
        <section aria-label="Membresías" className="flex flex-col gap-3">
          <h2 className="text-xl">Membresías</h2>
          <ul aria-label="Planes de membresía" className="flex flex-col gap-3">
            {memberships.map((plan) => (
              <PlanCard key={plan.id} plan={plan} />
            ))}
          </ul>
        </section>
      ) : null}
      {visible.map((program) => (
        <ProgramCard key={program.id} program={program} transfersEnabled={transfersEnabled} today={today} />
      ))}
    </>
  );
}
