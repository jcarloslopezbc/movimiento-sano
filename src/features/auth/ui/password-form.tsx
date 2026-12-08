"use client";

import { useActionState, useState } from "react";

import { Button } from "@/shared/ui/primitives/button";
import { Input } from "@/shared/ui/primitives/input";
import { Label } from "@/shared/ui/primitives/label";

import { PASSWORD_MIN_LENGTH } from "../domain/credentials";
import { setPasswordAction } from "./actions";
import type { PasswordFormState } from "./login-state";

const INITIAL: PasswordFormState = { status: "idle" };

export function PasswordForm() {
  const [state, action, pending] = useActionState(setPasswordAction, INITIAL);
  // Controlled, so the typed passwords survive the extra step that asks for the emailed code.
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  // Clear them once saved (adjusting state while rendering, as React recommends over an effect).
  const [handled, setHandled] = useState(state);
  if (state !== handled) {
    setHandled(state);
    if (state.status === "updated") {
      setPassword("");
      setConfirmation("");
    }
  }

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
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          aria-invalid={state.status === "error" || undefined}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="confirmation">Confirmar contraseña</Label>
        <Input
          id="confirmation"
          name="confirmation"
          type="password"
          autoComplete="new-password"
          minLength={PASSWORD_MIN_LENGTH}
          required
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
        />
      </div>
      {state.needsCode && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="code">Código de verificación</Label>
          <Input
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
          />
        </div>
      )}
      {state.status === "error" && (
        <p role="alert" className="text-sm font-semibold text-destructive">
          {state.message}
        </p>
      )}
      {(state.status === "updated" || state.status === "code_sent") && (
        <p role="status" className="text-sm text-muted-foreground">
          {state.message}
        </p>
      )}
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Guardando…" : "Actualizar contraseña"}
      </Button>
      {state.needsCode && (
        <Button
          type="submit"
          name="intent"
          value="resend-code"
          variant="ghost"
          formNoValidate
          disabled={pending}
        >
          Enviar otro código
        </Button>
      )}
    </form>
  );
}
