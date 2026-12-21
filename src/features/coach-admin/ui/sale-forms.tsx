"use client";

import { useActionState } from "react";

import { type Offer, periodCount } from "@/features/program/domain/sale";
import { Button } from "@/shared/ui/primitives/button";

import { CheckboxField, FormMessage, TextField } from "./fields";
import { IDLE } from "./form-state";
import { DeleteButton } from "./program-forms";
import { deleteOfferAction, saveOfferAction } from "./sale-actions";

const MONEY = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

// What an offer sells, in the coach's words: "3 periodos (bloques 1 a 6)" or the whole program.
export function offerScope(offer: Pick<Offer, "periods">, monthsPerPeriod: number, blockCount: number): string {
  const total = periodCount(monthsPerPeriod, blockCount);
  if (offer.periods === null) return `Todo el programa (${total} periodos)`;
  // Months per period changed after the offer was saved: it no longer fits the program. A program
  // without blocks yet has nothing to fit.
  if (blockCount > 0 && offer.periods >= total) return `${offer.periods} periodos: no cabe en un programa de ${total} periodos, revisa esta oferta`;
  const blocks = offer.periods * monthsPerPeriod;
  return `${offer.periods} ${offer.periods === 1 ? "periodo" : "periodos"} (${blocks} ${blocks === 1 ? "bloque" : "bloques"})`;
}

// One offer of the program (S2, S5): what it sells, its price, its access and whether it is on sale.
export function OfferForm({ programId, monthsPerPeriod, blockCount, offer }: { programId: string; monthsPerPeriod: number; blockCount: number; offer?: Offer }) {
  const [state, action, pending] = useActionState(saveOfferAction.bind(null, programId, offer?.id ?? null), IDLE);
  return (
    <form action={action} className="flex flex-col gap-4" aria-label={offer ? `Oferta ${offer.title}` : "Nueva oferta"}>
      <div className="grid grid-cols-2 gap-4">
        <TextField name="title" label="Nombre" state={state} defaultValue={offer?.title} hint="Por ejemplo Bimestre, Semestre o Año." required />
        <TextField
          name="periods"
          label="Periodos que incluye"
          state={state}
          defaultValue={offer?.periods}
          inputMode="numeric"
          hint={`Vacío = todo el programa (${periodCount(monthsPerPeriod, blockCount)} periodos).`}
        />
        <TextField name="priceMxn" label="Precio (MXN)" state={state} defaultValue={offer?.priceMxn} inputMode="decimal" required />
        <TextField name="accessMonths" label="Acceso (meses desde la compra)" state={state} defaultValue={offer?.accessMonths} inputMode="numeric" required />
        <TextField
          name="promoPriceMxn"
          label="Precio de lanzamiento (MXN)"
          state={state}
          defaultValue={offer?.promoPriceMxn ?? ""}
          inputMode="decimal"
          hint="Opcional, menor que el precio regular. Vacío = sin promoción."
        />
        <TextField
          name="promoUntil"
          label="Válido hasta (AAAA-MM-DD)"
          state={state}
          defaultValue={offer?.promoUntil ?? ""}
          hint="Último día de la promoción, día de Ciudad de México. Al día siguiente vale el precio regular."
        />
      </div>
      <CheckboxField name="isActive" label="A la venta" state={state} defaultValue={offer ? (offer.isActive ? "on" : "") : "on"} />
      <FormMessage state={state} />
      <Button type="submit" disabled={pending} className="self-start">
        {offer ? "Guardar oferta" : "Agregar oferta"}
      </Button>
    </form>
  );
}

export function OfferList({ programId, monthsPerPeriod, blockCount, offers }: { programId: string; monthsPerPeriod: number; blockCount: number; offers: Offer[] }) {
  if (offers.length === 0) return <p className="text-muted-foreground">Este programa todavía no tiene ofertas.</p>;
  return (
    <ul aria-label="Ofertas" className="flex flex-col gap-3">
      {offers.map((offer) => (
        <li key={offer.id} className="flex flex-col gap-3 rounded-lg border border-border bg-card px-3 py-3">
          <p className="text-sm">
            <strong>{offer.title}</strong>: {offerScope(offer, monthsPerPeriod, blockCount)} · {MONEY.format(offer.priceMxn)}
            {offer.promoPriceMxn != null && offer.promoUntil ? ` (lanzamiento ${MONEY.format(offer.promoPriceMxn)} hasta ${offer.promoUntil})` : ""} · {offer.accessMonths}{" "}
            {offer.accessMonths === 1 ? "mes" : "meses"} de acceso · {offer.isActive ? "a la venta" : "pausada"}
          </p>
          <details>
            <summary className="cursor-pointer text-sm underline-offset-4 hover:underline">Editar {offer.title}</summary>
            <div className="flex flex-col gap-4 pt-3">
              <OfferForm programId={programId} monthsPerPeriod={monthsPerPeriod} blockCount={blockCount} offer={offer} />
              <DeleteButton action={deleteOfferAction.bind(null, programId, offer.id)} label="Borrar oferta" confirm={`¿Borrar la oferta "${offer.title}"?`} />
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}
