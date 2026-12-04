"use client";

import { EyeIcon, EyeOffIcon, KeyRoundIcon, MailIcon } from "lucide-react";
import { useActionState, useState } from "react";

import { Button } from "@/shared/ui/primitives/button";
import { Input } from "@/shared/ui/primitives/input";
import { Label } from "@/shared/ui/primitives/label";

import { LOGIN_CODE_LENGTH } from "../domain/credentials";
import { loginAction } from "./actions";
import { INITIAL_LOGIN_STATE, type LoginState } from "./login-state";

function FormMessage({ state }: { state: LoginState }) {
  if (state.error) {
    return (
      <p role="alert" className="text-sm font-semibold text-destructive">
        {state.error}
      </p>
    );
  }
  if (state.step === "code" && state.notice) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {state.notice}
      </p>
    );
  }
  return null;
}

// Password with a 44 px show/hide toggle (Stitch "Inicio de Sesión").
function PasswordField({ id, invalid }: { id: string; invalid: boolean }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        name="password"
        type={shown ? "text" : "password"}
        autoComplete="current-password"
        required
        aria-invalid={invalid || undefined}
        className="pr-12"
      />
      <Button
        type="button"
        variant="ghost"
        size="icon-touch"
        aria-label="Mostrar contraseña"
        aria-pressed={shown}
        aria-controls={id}
        onClick={() => setShown((value) => !value)}
        className="absolute top-0 right-0 text-muted-foreground"
      >
        {shown ? <EyeOffIcon aria-hidden="true" /> : <EyeIcon aria-hidden="true" />}
      </Button>
    </div>
  );
}

// Divider above the secondary actions: the other way in (password or code) and, on the code
// step, changing the email or resending the code.
const DIVIDER = "border-t pt-3";

export function LoginForm({
  next,
  initialError,
}: {
  next: string;
  initialError?: string;
}) {
  const [state, action, pending] = useActionState(loginAction, {
    ...INITIAL_LOGIN_STATE,
    error: initialError,
  });

  if (state.step === "email") {
    return (
      <form action={action} className="flex flex-col gap-4 text-left">
        <input type="hidden" name="next" value={next} />
        <div className="flex flex-col gap-2">
          <Label htmlFor="email">Correo electrónico</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            required
            defaultValue={state.email}
            aria-invalid={Boolean(state.error) || undefined}
          />
        </div>
        <FormMessage state={state} />
        <Button type="submit" name="intent" value="send" size="lg" disabled={pending}>
          {pending ? "Enviando…" : "Enviar código"}
        </Button>
        <div className={DIVIDER}>
          <Button
            type="submit"
            name="intent"
            value="use-password"
            variant="link"
            size="touch"
            formNoValidate
            disabled={pending}
            className="mx-auto flex text-secondary-foreground"
          >
            <KeyRoundIcon aria-hidden="true" data-icon="inline-start" />
            Entrar con contraseña
          </Button>
        </div>
      </form>
    );
  }

  if (state.step === "password") {
    return (
      <form action={action} className="flex flex-col gap-4 text-left">
        <input type="hidden" name="next" value={next} />
        <div className="flex flex-col gap-2">
          <Label htmlFor="email">Correo electrónico</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            inputMode="email"
            required
            defaultValue={state.email}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="password">Contraseña</Label>
          <PasswordField id="password" invalid={Boolean(state.error)} />
        </div>
        <FormMessage state={state} />
        <Button type="submit" name="intent" value="password-sign-in" size="lg" disabled={pending}>
          {pending ? "Entrando…" : "Entrar"}
        </Button>
        <div className={DIVIDER}>
          <Button
            type="submit"
            name="intent"
            value="use-code"
            variant="link"
            size="touch"
            formNoValidate
            disabled={pending}
            className="mx-auto flex text-secondary-foreground"
          >
            <MailIcon aria-hidden="true" data-icon="inline-start" />
            Entrar con un código
          </Button>
        </div>
      </form>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4 text-left">
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="email" value={state.email} />
      <p className="text-muted-foreground">
        Si <strong className="text-foreground">{state.email}</strong> tiene una cuenta, te
        enviamos un correo con un enlace y un código de {LOGIN_CODE_LENGTH} dígitos. Abre el
        enlace o escribe el código aquí.
      </p>
      <div className="flex flex-col gap-2">
        <Label htmlFor="code">Código de {LOGIN_CODE_LENGTH} dígitos</Label>
        <Input
          id="code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]*"
          maxLength={LOGIN_CODE_LENGTH + 2}
          required
          autoFocus
          aria-invalid={Boolean(state.error) || undefined}
          placeholder={"•".repeat(LOGIN_CODE_LENGTH)}
          className="h-14 text-center font-display text-2xl tracking-[0.5em] tabular-nums placeholder:text-muted-foreground/40"
        />
      </div>
      <FormMessage state={state} />
      <Button type="submit" name="intent" value="verify" size="lg" disabled={pending}>
        {pending ? "Entrando…" : "Entrar"}
      </Button>
      <div className={`flex justify-between gap-2 ${DIVIDER}`}>
        <Button
          type="submit"
          name="intent"
          value="change-email"
          variant="link"
          size="touch"
          formNoValidate
          disabled={pending}
          className="text-secondary-foreground"
        >
          Usar otro correo
        </Button>
        <Button
          type="submit"
          name="intent"
          value="resend"
          variant="link"
          size="touch"
          formNoValidate
          disabled={pending}
          className="text-secondary-foreground"
        >
          Reenviar código
        </Button>
      </div>
    </form>
  );
}
