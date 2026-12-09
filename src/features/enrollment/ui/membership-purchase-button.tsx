"use client";

import { useActionState } from "react";

import { Button } from "@/shared/ui/primitives/button";

import { payMembershipByCardFormAction, requestMembershipTransferFormAction, subscribeToMembershipFormAction } from "./membership-actions";
import type { MembershipMethod } from "../domain/membership-offers";
import type { PurchaseState } from "./purchase-actions";

const IDLE: PurchaseState = {};

const ACTIONS = {
  card: { action: payMembershipByCardFormAction, text: "Pagar con tarjeta", busy: "Abriendo el pago…" },
  transfer: { action: requestMembershipTransferFormAction, text: "Pagar por transferencia", busy: "Registrando…" },
  card_recurring: { action: subscribeToMembershipFormAction, text: "Suscribirme", busy: "Abriendo el pago…" },
} as const;

// The pay button of one membership price: card opens Stripe once, a subscription opens Stripe to
// subscribe, transfer registers a pending payment.
export function MembershipPurchaseButton({ priceId, method, label }: { priceId: string; method: MembershipMethod; label: string }) {
  const { action: formAction, text, busy } = ACTIONS[method];
  const [state, action, pending] = useActionState(formAction, IDLE);

  return (
    <form action={action} className="flex flex-col gap-1">
      <input type="hidden" name="priceId" value={priceId} />
      <Button type="submit" variant={method === "transfer" ? "outline" : "default"} size="lg" className="w-full" disabled={pending} aria-label={`${text}: ${label}`}>
        {pending ? busy : text}
      </Button>
      {state.message ? (
        <p role="alert" className="text-sm font-semibold text-destructive">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
