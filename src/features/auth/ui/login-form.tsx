"use client";

import { EyeIcon, EyeOffIcon, KeyRoundIcon, MailIcon } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";

import { InstallGuide } from "@/features/install/ui/install-guide";
import { Button } from "@/shared/ui/primitives/button";
import { Input } from "@/shared/ui/primitives/input";
import { Label } from "@/shared/ui/primitives/label";

import { DISPLAY_NAME_MAX_LENGTH, LOGIN_CODE_LENGTH } from "../domain/credentials";
import { LOGIN_PATH, SIGN_UP_PATH } from "../domain/route-guard";
import { loginAction } from "./actions";
import { INITIAL_LOGIN_STATE, INITIAL_SIGN_UP_STATE, LOGIN_MESSAGES, type LoginState } from "./login-state";
import { TurnstileField } from "./turnstile-field";

const LOGIN_MESSAGES_INVALID_NAME = LOGIN_MESSAGES.invalidName;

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

const SECONDARY_LINK = "mx-auto flex min-h-11 items-center text-sm font-semibold text-secondary-foreground underline-offset-4 hover:underline";

export function LoginForm({
  next,
  initialError,
  signUp = false,
  turnstileSiteKey = null,
}: {
  next: string;
  initialError?: string;
  // Starts on the sign-up step (/registro); the code step is shared.
  signUp?: boolean;
  // Turnstile on (odd/tasks/e16-turnstile.md S1): the actions that email a code or try a password
  // wait for the widget's token.
  turnstileSiteKey?: string | null;
}) {
  const [state, action, pending] = useActionState(loginAction, {
    ...(signUp ? INITIAL_SIGN_UP_STATE : INITIAL_LOGIN_STATE),
    error: initialError,
  });
  const [humanReady, setHumanReady] = useState(false);
  const waitingForHuman = turnstileSiteKey !== null && !humanReady;
  const human = turnstileSiteKey ? <TurnstileField siteKey={turnstileSiteKey} onReadyChange={setHumanReady} /> : null;
  // Install entry at the end of the form (below its main action), never on the code step where she
  // is typing the emailed code.
  const installGuide = <InstallGuide variant="auth" />;

  if (state.step === "signup") {
    return (
      <form action={action} className="flex flex-col gap-4 text-left">
        <input type="hidden" name="next" value={next} />
        <div className="flex flex-col gap-2">
          <Label htmlFor="name">Tu nombre</Label>
          <Input
            id="name"
            name="name"
            autoComplete="name"
            required
            maxLength={DISPLAY_NAME_MAX_LENGTH + 20}
            defaultValue={state.name}
            aria-invalid={state.error === LOGIN_MESSAGES_INVALID_NAME || undefined}
          />
        </div>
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
            aria-invalid={(Boolean(state.error) && state.error !== LOGIN_MESSAGES_INVALID_NAME) || undefined}
          />
        </div>
        <p className="text-sm text-muted-foreground">
          Al crear tu cuenta aceptas el{" "}
          <Link href="/aviso-de-privacidad" className="font-semibold text-brand-dark underline underline-offset-4">
            aviso de privacidad
          </Link>
          .
        </p>
        {human}
        <FormMessage state={state} />
        <Button type="submit" name="intent" value="sign-up" size="lg" disabled={pending || waitingForHuman}>
          {pending ? "Creando…" : "Crear cuenta"}
        </Button>
        <div className={DIVIDER}>
          <Link href={LOGIN_PATH} className={SECONDARY_LINK}>
            Ya tengo cuenta
          </Link>
        </div>
        {installGuide}
      </form>
    );
  }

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
        {human}
        <FormMessage state={state} />
        <Button type="submit" name="intent" value="send" size="lg" disabled={pending || waitingForHuman}>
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
          <Link href={SIGN_UP_PATH} className={SECONDARY_LINK}>
            ¿Primera vez? Crear cuenta
          </Link>
        </div>
        {installGuide}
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
        {human}
        <FormMessage state={state} />
        <Button type="submit" name="intent" value="password-sign-in" size="lg" disabled={pending || waitingForHuman}>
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
        {installGuide}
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
      {/* Only "Reenviar código" needs the token: entering the code does not. */}
      {human}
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
          disabled={pending || waitingForHuman}
          className="text-secondary-foreground"
        >
          Reenviar código
        </Button>
      </div>
    </form>
  );
}
