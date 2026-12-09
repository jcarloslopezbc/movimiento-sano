"use client";

import { useActionState } from "react";

import { CheckboxField, FormMessage, TextField } from "@/features/coach-admin/ui/fields";
import { IDLE } from "@/features/coach-admin/ui/form-state";
import { Button } from "@/shared/ui/primitives/button";

import type { ReviewSettings } from "../domain/review-settings";
import { saveReviewSettingsAction } from "./review-settings-actions";

// Staff form for the price of one technique review and whether students can buy it (S2).
export function ReviewSettingsForm({ settings }: { settings: ReviewSettings }) {
  const [state, action, pending] = useActionState(saveReviewSettingsAction, IDLE);
  return (
    <form action={action} className="flex flex-col gap-4" aria-label="Precio de la revisión">
      <TextField
        name="price"
        label="Precio por revisión (MXN)"
        state={state}
        defaultValue={settings.priceMxn}
        inputMode="decimal"
        hint="Se cobra solo con tarjeta, una vez por cada video que la alumna envía."
      />
      <CheckboxField name="isActive" label="A la venta" state={state} defaultValue={settings.isActive ? 1 : 0} />
      <FormMessage state={state} />
      <Button type="submit" disabled={pending} className="self-start">
        Guardar
      </Button>
    </form>
  );
}
