"use client";

import { useActionState } from "react";

import { Button } from "@/shared/ui/primitives/button";

import type { AutoRenewView } from "../domain/membership-summary";
import { type AutoRenewState, setAutoRenewFormAction } from "./membership-actions";

const IDLE: AutoRenewState = {};

// The auto-renew switch of one active subscription: the button asks for the opposite of what is on.
export function AutoRenewForm({ membershipId, autoRenew }: { membershipId: string; autoRenew: AutoRenewView }) {
  const [state, action, pending] = useActionState(setAutoRenewFormAction, IDLE);
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="membershipId" value={membershipId} />
      <input type="hidden" name="autoRenew" value={String(!autoRenew.on)} />
      <p className="text-sm text-muted-foreground">{autoRenew.note}</p>
      <Button type="submit" variant="outline" size="lg" className="w-full" disabled={pending}>
        {pending ? "Guardando…" : autoRenew.action}
      </Button>
      {state.message ? (
        <p role="alert" className="text-sm font-semibold text-destructive">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
