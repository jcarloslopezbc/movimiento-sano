import { connection } from "next/server";

import { createServerSupabase } from "@/shared/infrastructure/supabase/server";
import { Card, CardContent } from "@/shared/ui/primitives/card";

import { blockStatusLabel, presentOffer, type StorefrontProgram } from "../domain/storefront";
import { createSupabaseEnrollmentRepository } from "../infrastructure/supabase-enrollment-repository";
import { PurchaseButtons } from "./purchase-buttons";

// The programs on sale for her (Stitch "Compra y Periodos"): her blocks, then one card per offer
// with what it includes and its price on the right, and its own pay buttons.

function ProgramCard({ program, transfersEnabled }: { program: StorefrontProgram; transfersEnabled: boolean }) {
  const heading = program.title ?? "Programa disponible";
  return (
    <section aria-label={heading} className="flex flex-col gap-3">
      <h2 className="text-xl">{heading}</h2>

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
              const view = presentOffer(offer, { monthsPerPeriod: program.monthsPerPeriod, nextBlock: program.nextBlock, blockCount: program.outline.length });
              return (
                <li key={offer.id}>
                  <Card className="gap-4 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <h3 className="text-base leading-snug">{offer.title}</h3>
                        {view.includes ? <p className="text-sm text-muted-foreground">Incluye {view.includes}</p> : null}
                        <p className="text-sm text-muted-foreground">{view.access}</p>
                      </div>
                      <p className="shrink-0 text-right font-display text-xl font-bold text-primary tabular-nums">{view.price}</p>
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

export async function Storefront() {
  // Per-request content: offers, her next block and her blocks depend on the signed-in student.
  await connection();
  const supabase = await createServerSupabase();
  const { programs, transfersEnabled } = await createSupabaseEnrollmentRepository(supabase).readStorefront();
  // A program with nothing on sale and no enrollment of hers has nothing to show.
  const visible = programs.filter((program) => program.offers.length > 0 || program.outline.length > 0);

  if (visible.length === 0) return <p className="text-center text-muted-foreground">Por ahora no hay programas a la venta.</p>;
  return (
    <>
      {visible.map((program) => (
        <ProgramCard key={program.id} program={program} transfersEnabled={transfersEnabled} />
      ))}
    </>
  );
}
