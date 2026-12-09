"use client";

import { useActionState } from "react";

import { Button } from "@/shared/ui/primitives/button";

import { type ReviewCheckoutState, startReviewCheckoutAction } from "./review-checkout-actions";

const IDLE: ReviewCheckoutState = {};

// Pays one technique review by card (S3).
export function ReviewBuyButton() {
  const [state, action, pending] = useActionState(startReviewCheckoutAction, IDLE);
  return (
    <form action={action} className="flex flex-col gap-2">
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Abriendo el pago…" : "Pagar revisión con tarjeta"}
      </Button>
      {state.message ? (
        <p role="alert" className="text-sm font-semibold text-destructive">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
