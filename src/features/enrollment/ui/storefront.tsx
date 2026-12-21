import { Lock } from "lucide-react";
import { connection } from "next/server";

import { accessToday } from "@/features/workout-session/domain/today";
import { membershipsEnabled } from "@/shared/infrastructure/memberships-enabled";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";
import { Card, CardContent } from "@/shared/ui/primitives/card";

import { type MembershipPlanView, presentMembershipPlans } from "../domain/membership-offers";
import { accessNotice, blockStatusLabel, dayLabel, presentOffer, type PreviewBlock, type StorefrontProgram } from "../domain/storefront";
import { createSupabaseEnrollmentRepository } from "../infrastructure/supabase-enrollment-repository";
import { MembershipPurchaseButton } from "./membership-purchase-button";
import { PurchaseButtons } from "./purchase-buttons";

// The programs on sale for her (Stitch "Compra y Periodos"): her blocks, then one card per offer
// with what it includes and its price on the right, and its own pay buttons.

// What the program contains, all locked until she buys it (odd/tasks/e27-strength-launch.md S3):
// each block's name and goal, then its weeks with the name of each day. Names only.
function LockedPreview({ heading, blocks }: { heading: string; blocks: PreviewBlock[] }) {
  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-2">
        <h3 className="flex items-center gap-2 text-base">
          <Lock aria-hidden="true" className="size-4 text-muted-foreground" />
          Contenido del programa <span className="text-sm font-normal text-muted-foreground">(se desbloquea al comprar)</span>
        </h3>
        <ol aria-label={`Bloques de ${heading}`} className="flex flex-col gap-2">
          {blocks.map((block) => (
            <li key={block.position}>
              <details className="group rounded-lg border border-border px-3 py-2">
                <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm font-semibold">
                  <span>
                    Bloque {block.position}: {block.title}
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-xs font-normal text-muted-foreground">
                    <Lock aria-hidden="true" className="size-3.5" />
                    Bloqueado
                  </span>
                </summary>
                <div className="flex flex-col gap-3 pb-2 pt-1 text-sm">
                  {block.goal ? <p className="whitespace-pre-line text-muted-foreground">{block.goal}</p> : null}
                  <ol aria-label={`Semanas del bloque ${block.position}`} className="flex flex-col gap-2">
                    {block.weeks.map((week) => (
                      <li key={week.position} className="flex flex-col gap-0.5">
                        <span className="font-semibold">Semana {week.position}</span>
                        {!week.published ? (
                          <span className="text-muted-foreground">Próximamente</span>
                        ) : week.days.length > 0 ? (
                          <ul className="flex flex-col gap-0.5 text-muted-foreground">
                            {week.days.map((day) => (
                              <li key={day.index}>{dayLabel(day)}</li>
                            ))}
                          </ul>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                </div>
              </details>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

function ProgramCard({ program, transfersEnabled, today }: { program: StorefrontProgram; transfersEnabled: boolean; today: string }) {
  const heading = program.title ?? "Programa disponible";
  const notice = accessNotice(program, today);
  return (
    <section aria-label={heading} className="flex flex-col gap-3">
      <h2 className="text-xl">{heading}</h2>
      {/* Pre-sale (odd/tasks/e27-strength-launch.md S4): when access starts, for everyone. */}
      {notice ? <p className="text-sm font-semibold text-secondary-foreground">{notice}</p> : null}

      {/* The description and the locked breakdown are for programs she has not bought. */}
      {program.outline.length === 0 && program.description ? <p className="whitespace-pre-line text-sm text-muted-foreground">{program.description}</p> : null}
      {program.outline.length === 0 && program.preview.length > 0 ? <LockedPreview heading={heading} blocks={program.preview} /> : null}

      {program.outline.length > 0 ? (
        <Card size="sm">
          <CardContent>
            <ol aria-label={`Tus bloques de ${heading}`} className="flex flex-col gap-1 text-sm">
              {program.outline.map((block) => (
                <li key={block.position} className="flex justify-between gap-4">
                  <span>
                    Bloque {block.position}: {block.title}
                  </span>
                  <span className={block.unlocked ? "font-semibold text-secondary-foreground" : "text-muted-foreground"}>{blockStatusLabel(block)}</span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      ) : null}

      {program.offers.length === 0 ? null : program.nextBlock === null ? (
        <p className="text-muted-foreground">Ya compraste todos los bloques de este programa.</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">Tu próxima compra empieza en el bloque {program.nextBlock}.</p>
          <ul aria-label={`Ofertas de ${heading}`} className="flex flex-col gap-3">
            {program.offers.map((offer) => {
              const view = presentOffer(offer, program);
              return (
                <li key={offer.id}>
                  <Card className="gap-4 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <h3 className="text-base leading-snug">{offer.title}</h3>
                        {view.includes ? <p className="text-sm text-muted-foreground">Incluye {view.includes}</p> : null}
                        <p className="text-sm text-muted-foreground">{view.access}</p>
                        {view.launchNote ? <p className="text-sm font-medium text-primary">{view.launchNote}</p> : null}
                      </div>
                      <div className="flex shrink-0 flex-col items-end">
                        {view.regularPrice ? (
                          <s className="text-sm text-muted-foreground tabular-nums">
                            <span className="sr-only">Antes </span>
                            {view.regularPrice}
                          </s>
                        ) : null}
                        <p className="text-right font-display text-xl font-bold text-primary tabular-nums">{view.price}</p>
                      </div>
                    </div>
                    <PurchaseButtons offerId={offer.id} offerTitle={offer.title} transfersEnabled={transfersEnabled} />
                  </Card>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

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
