"use client";

import { CheckCircle2Icon, CheckIcon, ShieldCheckIcon } from "lucide-react";
import Link from "next/link";
import { startTransition, useActionState, useId, type FormEvent, type ReactNode } from "react";

import { Button } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

import { CONDITIONS, ENVIRONMENTS, GOALS, LEVELS, POSTPARTUM_STATUSES, type OnboardingField, type Option } from "../domain/questionnaire";
import { submitOnboardingAction } from "./onboarding-actions";
import { INITIAL_ONBOARDING_STATE, type OnboardingState } from "./onboarding-state";

// The questionnaire (odd/tasks/e4-onboarding.md S2), laid out after the Stitch design "Onboarding de
// Salud y Consentimiento": one card per question (tiles for one answer, chips for several), each
// with its own error, then the health disclaimer and the two required acceptances. Inputs stay
// native radios and checkboxes inside their labels. After a failed save it keeps her answers.

function FieldError({ id, error }: { id: string; error?: string }) {
  return error ? (
    <p id={id} className="text-sm font-semibold text-destructive">
      {error}
    </p>
  ) : null;
}

function ChoiceGroup({
  legend,
  hint,
  layout,
  error,
  children,
}: {
  legend: string;
  hint?: string;
  layout: "tiles" | "chips";
  error?: string;
  children: ReactNode;
}) {
  const errorId = useId();
  const hintId = useId();
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;
  return (
    <Card size="sm">
      <CardContent>
        <fieldset className="flex flex-col gap-3" aria-invalid={Boolean(error) || undefined} aria-describedby={describedBy}>
          <legend className="mb-3 font-display text-lg leading-snug font-bold">{legend}</legend>
          {hint ? (
            <p id={hintId} className="-mt-2 text-sm text-muted-foreground">
              {hint}
            </p>
          ) : null}
          <div className={layout === "tiles" ? "flex flex-col gap-2" : "flex flex-wrap gap-2"}>{children}</div>
          <FieldError id={errorId} error={error} />
        </fieldset>
      </CardContent>
    </Card>
  );
}

// A native input inside its label, transparent over the whole tile: the tile is the 44-48 px target
// and shows the checked and focus states.
const FOCUS = "has-focus-visible:ring-3 has-focus-visible:ring-ring/50";
const COVER = "absolute inset-0 size-full cursor-pointer appearance-none opacity-0";

function Tile({ name, value, label, checked }: { name: string; value: string; label: string; checked: boolean }) {
  return (
    <label
      className={`group relative flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-lg border-2 border-transparent bg-muted px-4 py-2.5 font-display text-sm font-bold ring-1 ring-border transition-colors has-checked:border-primary has-checked:bg-secondary has-checked:text-secondary-foreground ${FOCUS}`}
    >
      <input type="radio" name={name} value={value} defaultChecked={checked} className={COVER} />
      {label}
      <CheckCircle2Icon aria-hidden="true" className="size-5 shrink-0 opacity-0 group-has-checked:opacity-100" />
    </label>
  );
}

function Chip({ name, value, label, checked }: { name: string; value: string; label: string; checked: boolean }) {
  return (
    <label
      className={`group relative inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg bg-muted px-3.5 py-2 font-display text-sm font-bold ring-1 ring-border transition-colors has-checked:bg-primary has-checked:text-primary-foreground has-checked:ring-primary ${FOCUS}`}
    >
      <input type="checkbox" name={name} value={value} defaultChecked={checked} className={COVER} />
      <CheckIcon aria-hidden="true" className="hidden size-4 group-has-checked:block" />
      {label}
    </label>
  );
}

function SingleChoice({
  name,
  legend,
  hint,
  options,
  state,
}: {
  name: Exclude<OnboardingField, "conditions" | "acceptDisclaimer" | "acceptPrivacy">;
  legend: string;
  hint?: string;
  options: readonly Option<string>[];
  state: OnboardingState;
}) {
  return (
    <ChoiceGroup legend={legend} hint={hint} layout="tiles" error={state.errors?.[name]}>
      {options.map((option) => (
        <Tile key={option.value} name={name} value={option.value} label={option.label} checked={state.values?.[name] === option.value} />
      ))}
    </ChoiceGroup>
  );
}

function Acceptance({ name, state, children }: { name: "acceptDisclaimer" | "acceptPrivacy"; state: OnboardingState; children: ReactNode }) {
  const id = useId();
  const errorId = useId();
  const error = state.errors?.[name];
  return (
    <div className="flex flex-col gap-1">
      <div className="flex min-h-11 items-start gap-3 rounded-lg bg-muted p-3 ring-1 ring-border">
        <input
          id={id}
          type="checkbox"
          name={name}
          defaultChecked={state.values?.[name] === "on"}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error ? errorId : undefined}
          className="mt-0.5 size-5 shrink-0 accent-primary"
        />
        <label htmlFor={id} className="text-sm text-pretty">
          {children}
        </label>
      </div>
      <FieldError id={errorId} error={error} />
    </div>
  );
}

export function OnboardingForm({ disclaimer }: { disclaimer: ReactNode }) {
  const [state, action, pending] = useActionState(submitOnboardingAction, INITIAL_ONBOARDING_STATE);
  // Submitted by hand, not as `<form action>`: React resets a form action's fields when the action's
  // transition ends, which can come after the page streams and wipe answers she just fixed.
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => action(formData));
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <SingleChoice name="goal" legend="Objetivo" hint="Lo que más quieres lograr este año." options={GOALS} state={state} />
      <SingleChoice name="environment" legend="Dónde entrenas" options={ENVIRONMENTS} state={state} />
      <SingleChoice name="level" legend="Nivel" options={LEVELS} state={state} />
      <SingleChoice name="postpartumStatus" legend="Posparto" hint="Adaptamos cargas, respiración e impacto según tu etapa." options={POSTPARTUM_STATUSES} state={state} />
      <ChoiceGroup legend="Molestias o condiciones (opcional)" hint="Puedes elegir varias." layout="chips" error={state.errors?.conditions}>
        {CONDITIONS.map((condition) => (
          <Chip key={condition} name="conditions" value={condition} label={condition} checked={state.values?.conditions.includes(condition) ?? false} />
        ))}
      </ChoiceGroup>

      <Card size="sm">
        <CardContent className="flex flex-col gap-3">
          <h2 className="flex items-center gap-2 text-lg">
            <ShieldCheckIcon aria-hidden="true" className="size-5 text-secondary-foreground" />
            Deslinde de salud
          </h2>
          <div className="flex flex-col gap-3 text-sm text-muted-foreground">{disclaimer}</div>
          <Acceptance name="acceptDisclaimer" state={state}>
            Leí y acepto el deslinde de salud.
          </Acceptance>
          <Acceptance name="acceptPrivacy" state={state}>
            Leí y acepto el{" "}
            <Link href="/aviso-de-privacidad" target="_blank" className="font-semibold text-secondary-foreground underline underline-offset-4">
              aviso de privacidad
            </Link>
            , incluido el tratamiento de mis datos de salud.
          </Acceptance>
        </CardContent>
      </Card>

      {state.message ? (
        <p role="alert" className="text-sm font-semibold text-destructive">
          {state.message}
        </p>
      ) : null}
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Guardando…" : "Empezar"}
      </Button>
    </form>
  );
}
