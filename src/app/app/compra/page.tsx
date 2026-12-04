import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { blockStatusLabel, presentOffer, type StorefrontProgram } from "@/features/enrollment/domain/storefront";
import { createSupabaseEnrollmentRepository } from "@/features/enrollment/infrastructure/supabase-enrollment-repository";
import { PurchaseButtons } from "@/features/enrollment/ui/purchase-buttons";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = {
  title: "Comprar un programa",
};

function ProgramCard({ program, transfersEnabled }: { program: StorefrontProgram; transfersEnabled: boolean }) {
  const heading = program.title ?? "Programa disponible";
  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <h2 className="text-2xl">{heading}</h2>

        {program.outline.length > 0 ? (
          <ol aria-label={`Tus bloques de ${heading}`} className="flex flex-col gap-1 text-sm">
            {program.outline.map((block) => (
              <li key={block.position} className="flex justify-between gap-4">
                <span>
                  Bloque {block.position}: {block.title}
                </span>
                <span className={block.unlocked ? "font-semibold text-brand-dark" : "text-muted-foreground"}>{blockStatusLabel(block)}</span>
              </li>
            ))}
          </ol>
        ) : null}

        {program.offers.length === 0 ? null : program.nextBlock === null ? (
          <p className="text-muted-foreground">Ya compraste todos los bloques de este programa.</p>
        ) : (
          <>
            <p className="text-muted-foreground">Tu próxima compra empieza en el bloque {program.nextBlock}.</p>
            <ul aria-label={`Ofertas de ${heading}`} className="flex flex-col gap-4">
              {program.offers.map((offer) => {
                const view = presentOffer(offer, { monthsPerPeriod: program.monthsPerPeriod, nextBlock: program.nextBlock });
                return (
                  <li key={offer.id} className="flex flex-col gap-3 rounded-xl border-2 border-border p-4">
                    <div className="flex flex-col gap-1">
                      <h3 className="text-lg font-bold">{offer.title}</h3>
                      <p className="text-2xl font-bold text-brand-dark">{view.price}</p>
                      {view.includes ? <p>Incluye {view.includes}</p> : null}
                      <p className="text-sm text-muted-foreground">{view.access}</p>
                    </div>
                    <PurchaseButtons offerId={offer.id} offerTitle={offer.title} transfersEnabled={transfersEnabled} />
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  );
}

async function Storefront() {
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

export default function PurchasePage() {
  return (
    <main className="flex flex-1 flex-col items-center gap-6 px-4 py-10">
      <div className="flex w-full max-w-xl flex-col gap-6">
        <div className="flex flex-col gap-2 text-center">
          <p className="eyebrow">Compra</p>
          <h1 className="text-3xl">Elige tu programa</h1>
        </div>
        <Suspense>
          <Storefront />
        </Suspense>
        <Link href="/app" className="text-center text-sm font-semibold text-brand-dark underline-offset-4 hover:underline">
          Volver a tu Guía Anual
        </Link>
      </div>
    </main>
  );
}
