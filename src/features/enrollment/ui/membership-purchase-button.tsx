"use client";

import { useActionState } from "react";

import { Button } from "@/shared/ui/primitives/button";

import { payMembershipByCardFormAction, requestMembershipTransferFormAction } from "./membership-actions";
import type { PurchaseState } from "./purchase-actions";

const IDLE: PurchaseState = {};

// The pay button of one membership price: card opens Stripe, transfer registers a pending payment.
export function MembershipPurchaseButton({ priceId, method, label }: { priceId: string; method: "card" | "transfer"; label: string }) {
  const [state, action, pending] = useActionState(method === "card" ? payMembershipByCardFormAction : requestMembershipTransferFormAction, IDLE);
  const text = method === "card" ? "Pagar con tarjeta" : "Pagar por transferencia";
  const busy = method === "card" ? "Abriendo el pago…" : "Registrando…";

  return (
    <form action={action} className="flex flex-col gap-1">
      <input type="hidden" name="priceId" value={priceId} />
      <Button type="submit" variant={method === "card" ? "default" : "outline"} size="lg" className="w-full" disabled={pending} aria-label={`${text}: ${label}`}>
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
