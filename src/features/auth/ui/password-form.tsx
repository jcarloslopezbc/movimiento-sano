"use client";

import { useActionState } from "react";

import { Button } from "@/shared/ui/primitives/button";
import { Input } from "@/shared/ui/primitives/input";
import { Label } from "@/shared/ui/primitives/label";

import { PASSWORD_MIN_LENGTH } from "../domain/credentials";
import { setPasswordAction } from "./actions";
import type { PasswordFormState } from "./login-state";

const INITIAL: PasswordFormState = { status: "idle" };

export function PasswordForm() {
  const [state, action, pending] = useActionState(setPasswordAction, INITIAL);

  return (
    <form action={action} className="flex flex-col gap-4 text-left">
      <div className="flex flex-col gap-2">
        <Label htmlFor="password">Nueva contraseña</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={PASSWORD_MIN_LENGTH}
          required
          aria-invalid={state.status === "error" || undefined}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="confirmation">Repite la contraseña</Label>
        <Input
          id="confirmation"
          name="confirmation"
          type="password"
          autoComplete="new-password"
          minLength={PASSWORD_MIN_LENGTH}
          required
        />
      </div>
      {state.status === "error" && (
        <p role="alert" className="text-sm font-semibold text-destructive">
          {state.message}
        </p>
      )}
      {state.status === "updated" && (
        <p role="status" className="text-sm text-muted-foreground">
          {state.message}
        </p>
      )}
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Guardando…" : "Guardar contraseña"}
      </Button>
    </form>
  );
}
