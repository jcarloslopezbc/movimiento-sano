"use client";

import { useActionState, useState, useTransition } from "react";

import { FormMessage, MarkdownField, TextField } from "@/features/coach-admin/ui/fields";
import { type FormState, IDLE } from "@/features/coach-admin/ui/form-state";
import { attachProgramWelcomeVideoAction, detachProgramWelcomeVideoAction } from "@/features/coach-admin/ui/video-actions";
import { VideoPicker } from "@/features/coach-admin/ui/video-picker";
import { Button } from "@/shared/ui/primitives/button";

import type { EquipmentItem } from "../domain/welcome";
import { addEquipmentAction, deleteEquipmentAction, saveWelcomeTextAction, updateEquipmentAction } from "./welcome-admin-actions";
import type { AdminWelcome } from "./welcome-admin-data";

// The welcome section of a program in the CMS (odd/tasks/e14-wix-parity.md S2): video, text and
// "Lo que necesitas" with optional product links.

export function WelcomeEditor({ programId, welcome }: { programId: string; welcome: AdminWelcome }) {
  const [state, action, pending] = useActionState(saveWelcomeTextAction.bind(null, programId), IDLE);
  return (
    <div className="flex flex-col gap-6">
      <VideoPicker
        label="Video de bienvenida"
        current={welcome.video}
        attach={attachProgramWelcomeVideoAction.bind(null, programId)}
        detach={detachProgramWelcomeVideoAction.bind(null, programId)}
      />
      <form action={action} className="flex flex-col gap-4" aria-label="Texto de bienvenida">
        <MarkdownField name="welcomeMd" label="Texto de bienvenida" state={state} defaultValue={welcome.welcomeMd} hint="Lo leen tus alumnas antes de empezar. Máximo 4000 caracteres." />
        <FormMessage state={state} />
        <Button type="submit" disabled={pending} className="self-start">
          Guardar bienvenida
        </Button>
      </form>
      <section className="flex flex-col gap-3" aria-labelledby="lo-que-necesitas">
        <h3 id="lo-que-necesitas" className="text-lg">
          Lo que necesitas
        </h3>
        <ul aria-label="Artículos" className="flex flex-col gap-3">
          {welcome.equipment.map((item) => (
            <li key={item.id} className="rounded-lg border border-border p-3">
              <EquipmentForm item={item} />
            </li>
          ))}
        </ul>
        {/* Keyed by the count so the form starts empty again after an item is added. */}
        <AddEquipmentForm key={welcome.equipment.length} programId={programId} />
      </section>
    </div>
  );
}

function EquipmentFields({ state, item }: { state: FormState; item?: EquipmentItem }) {
  return (
    <>
      <TextField name="name" label="Artículo" state={state} defaultValue={item?.name} />
      <TextField name="url" label="Enlace del producto (opcional)" state={state} defaultValue={item?.url} hint="Por ejemplo https://amzn.to/... o un enlace de Mercado Libre." />
    </>
  );
}

function EquipmentForm({ item }: { item: EquipmentItem }) {
  const [state, action, pending] = useActionState(updateEquipmentAction.bind(null, item.id), IDLE);
  const [removing, startRemoving] = useTransition();
  const [removeState, setRemoveState] = useState<FormState>(IDLE);
  return (
    <form action={action} className="flex flex-col gap-3" aria-label={`Artículo ${item.name}`}>
      <EquipmentFields state={state} item={item} />
      <FormMessage state={state} />
      <FormMessage state={removeState} />
      <div className="flex gap-2">
        <Button type="submit" variant="outline" disabled={pending}>
          Guardar
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={removing}
          onClick={() => startRemoving(async () => setRemoveState(await deleteEquipmentAction(item.id)))}
        >
          Quitar
        </Button>
      </div>
    </form>
  );
}

function AddEquipmentForm({ programId }: { programId: string }) {
  const [state, action, pending] = useActionState(addEquipmentAction.bind(null, programId), IDLE);
  return (
    <form action={action} className="flex flex-col gap-3" aria-label="Agregar artículo">
      <EquipmentFields state={state} />
      <FormMessage state={state} />
      <Button type="submit" disabled={pending} className="self-start">
        Agregar artículo
      </Button>
    </form>
  );
}
