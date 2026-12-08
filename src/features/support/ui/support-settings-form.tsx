"use client";

import { useActionState } from "react";

import { TextField, FormMessage } from "@/features/coach-admin/ui/fields";
import { IDLE } from "@/features/coach-admin/ui/form-state";
import { Button } from "@/shared/ui/primitives/button";

import { type SupportContact, whatsappLink } from "../domain/support-contact";
import { saveSupportContactAction } from "./support-actions";

// Staff form for the support WhatsApp number and email (S8). The number is used only for the wa.me link.
export function SupportSettingsForm({ contact }: { contact: SupportContact }) {
  const [state, action, pending] = useActionState(saveSupportContactAction, IDLE);
  const link = whatsappLink(contact.whatsappNumber);
  return (
    <form action={action} className="flex flex-col gap-4" aria-label="Contacto de soporte">
      <TextField
        name="whatsappNumber"
        label="Número de WhatsApp"
        state={state}
        defaultValue={contact.whatsappNumber ? `+${contact.whatsappNumber}` : ""}
        inputMode="numeric"
        hint='Con lada del país, por ejemplo "+52 1 55 1234 5678". Solo se usa para el enlace de contacto por WhatsApp.'
      />
      <TextField name="email" label="Correo de soporte" state={state} defaultValue={contact.email ?? ""} />
      {link ? (
        <p className="text-sm">
          Enlace de WhatsApp:{" "}
          <a href={link} className="underline" target="_blank" rel="noreferrer">
            {link}
          </a>
        </p>
      ) : null}
      <FormMessage state={state} />
      <Button type="submit" disabled={pending} className="self-start">
        Guardar
      </Button>
    </form>
  );
}
