"use client";

import { useActionState } from "react";

import type { AlertSettings } from "@/features/alerts/domain/settings";
import { Button } from "@/shared/ui/primitives/button";

import { saveAlertSettingsAction } from "./alert-actions";
import { FormMessage, TextField } from "./fields";
import { IDLE } from "./form-state";

// The thresholds of the alerts (odd/tasks/e7-check-ins.md S2). They apply from the next daily run.
export function AlertSettingsForm({ settings }: { settings: AlertSettings }) {
  const [state, action, pending] = useActionState(saveAlertSettingsAction, IDLE);
  return (
    <form action={action} className="flex flex-col gap-4" aria-label="Umbrales de alertas">
      <TextField
        name="fatigueThreshold"
        label="Fatiga mínima que alerta (1 a 10)"
        state={state}
        defaultValue={settings.fatigueThreshold}
        inputMode="numeric"
        hint="Un check-in semanal con esta fatiga o más cuenta para la racha."
      />
      <TextField
        name="fatigueWeeks"
        label="Check-ins seguidos con fatiga alta"
        state={state}
        defaultValue={settings.fatigueWeeks}
        inputMode="numeric"
        hint="Semanas consecutivas (1 a 12) para crear la alerta."
      />
      <TextField
        name="inactiveDays"
        label="Días sin sesión completada"
        state={state}
        defaultValue={settings.inactiveDays}
        inputMode="numeric"
        hint="De 1 a 365 días; se cuentan desde la última sesión o desde el inicio de la inscripción."
      />
      <FormMessage state={state} />
      <Button type="submit" disabled={pending} className="self-start">
        Guardar umbrales
      </Button>
    </form>
  );
}
