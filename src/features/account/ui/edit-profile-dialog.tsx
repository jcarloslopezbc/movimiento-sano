"use client";

import { PencilIcon } from "lucide-react";
import { useActionState, useId } from "react";

import { Button } from "@/shared/ui/primitives/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/shared/ui/primitives/dialog";
import { Input } from "@/shared/ui/primitives/input";
import { Label } from "@/shared/ui/primitives/label";

import { DISPLAY_NAME_MAX_LENGTH } from "@/features/auth/domain/credentials";
import { allowedTimezones } from "../domain/timezone";
import { saveProfileAction } from "./profile-actions";
import type { ProfileFormState } from "./profile-state";

const INITIAL: ProfileFormState = { status: "idle" };

export function EditProfileDialog({ displayName, timezone }: { displayName: string; timezone: string }) {
  const [state, action, pending] = useActionState(saveProfileAction, INITIAL);
  const nameId = useId();
  const zoneId = useId();
  return (
    <Dialog>
      <DialogTrigger render={<Button type="button" variant="soft" size="touch" />}>
        <PencilIcon aria-hidden="true" data-icon="inline-start" />
        Editar
      </DialogTrigger>
      <DialogContent closeLabel="Cerrar edición">
        <DialogHeader>
          <DialogTitle>Editar perfil</DialogTitle>
          <DialogDescription>Así te vemos en la app.</DialogDescription>
        </DialogHeader>
        <form action={action} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor={nameId}>Nombre visible</Label>
            <Input
              id={nameId}
              name="displayName"
              defaultValue={displayName}
              autoComplete="name"
              maxLength={DISPLAY_NAME_MAX_LENGTH * 2}
              required
              aria-invalid={state.status === "invalid" || undefined}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={zoneId}>Zona horaria</Label>
            <select
              id={zoneId}
              name="timezone"
              defaultValue={timezone}
              className="h-11 rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {allowedTimezones(timezone).map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          {state.status === "invalid" || state.status === "error" ? (
            <p role="alert" className="text-sm font-semibold text-destructive">
              {state.message}
            </p>
          ) : null}
          {state.status === "saved" ? (
            <p role="status" className="text-sm text-muted-foreground">
              {state.message}
            </p>
          ) : null}
          <Button type="submit" size="lg" disabled={pending}>
            {pending ? "Guardando…" : "Guardar cambios"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
