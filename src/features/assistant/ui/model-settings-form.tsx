"use client";

import { useActionState } from "react";

import { FormMessage, TextField } from "@/features/coach-admin/ui/fields";
import { IDLE } from "@/features/coach-admin/ui/form-state";
import { Button } from "@/shared/ui/primitives/button";

import { saveAssistantModelAction } from "./save-model-action";

// S3: "Modelo del asistente", collapsed under the chat.
export function ModelSettingsForm({ model }: { model: string }) {
  const [state, action, pending] = useActionState(saveAssistantModelAction, IDLE);
  return (
    <details className="rounded-lg border border-border bg-card p-4">
      <summary className="min-h-11 cursor-pointer py-2 font-bold">Configuración</summary>
      <form action={action} className="mt-2 flex flex-col gap-4" aria-label="Modelo del asistente">
        <TextField name="model" label="Modelo del asistente" state={state} defaultValue={model} />
        <p className="text-sm text-muted-foreground">
          Usa el ID de OpenRouter (proveedor/modelo). Elige uno que soporte herramientas en{" "}
          <a className="font-semibold underline" href="https://openrouter.ai/models?supported_parameters=tools" target="_blank" rel="noreferrer">
            openrouter.ai/models
          </a>
          . Los modelos gratuitos (:free) tienen límites diarios de uso.
        </p>
        <FormMessage state={state} />
        <Button type="submit" disabled={pending} className="self-start">
          Guardar modelo
        </Button>
      </form>
    </details>
  );
}
