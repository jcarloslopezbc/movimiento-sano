"use client";

import { useActionState } from "react";

import { Button } from "@/shared/ui/primitives/button";

import { type PurchaseState, payByCardFormAction, requestTransferFormAction } from "./purchase-actions";

const IDLE: PurchaseState = {};

// The pay buttons of one offer. Transfer shows only when the administrator enabled it.
export function PurchaseButtons({ offerId, offerTitle, transfersEnabled }: { offerId: string; offerTitle: string; transfersEnabled: boolean }) {
  const [cardState, cardAction, cardPending] = useActionState(payByCardFormAction, IDLE);
  const [transferState, transferAction, transferPending] = useActionState(requestTransferFormAction, IDLE);
  const message = cardState.message ?? transferState.message;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-2 sm:flex-row">
        <form action={cardAction} className="flex-1">
          <input type="hidden" name="offerId" value={offerId} />
          <Button type="submit" size="lg" className="w-full" disabled={cardPending || transferPending} aria-label={`Pagar con tarjeta: ${offerTitle}`}>
            {cardPending ? "Abriendo el pago…" : "Pagar con tarjeta"}
          </Button>
        </form>
        {transfersEnabled ? (
          <form action={transferAction} className="flex-1">
            <input type="hidden" name="offerId" value={offerId} />
            <Button type="submit" variant="outline" size="lg" className="w-full" disabled={cardPending || transferPending} aria-label={`Pagar por transferencia: ${offerTitle}`}>
              {transferPending ? "Registrando…" : "Pagar por transferencia"}
            </Button>
          </form>
        ) : null}
      </div>
      {message ? (
        <p role="alert" className="text-sm font-semibold text-destructive">
          {message}
        </p>
      ) : null}
    </div>
  );
}
