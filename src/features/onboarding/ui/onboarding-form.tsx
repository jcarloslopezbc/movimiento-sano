"use client";

import Link from "next/link";
import { startTransition, useActionState, useId, type FormEvent, type ReactNode } from "react";

import { Button } from "@/shared/ui/primitives/button";

import { CONDITIONS, ENVIRONMENTS, GOALS, LEVELS, POSTPARTUM_STATUSES, type OnboardingField, type Option } from "../domain/questionnaire";
import { submitOnboardingAction } from "./onboarding-actions";
import { INITIAL_ONBOARDING_STATE, type OnboardingState } from "./onboarding-state";

// The questionnaire (odd/tasks/e4-onboarding.md S2): one group per question, each with its own
// error, then the two required acceptances. After a failed save it keeps her answers.

function FieldError({ id, error }: { id: string; error?: string }) {
  return error ? (
    <p id={id} className="text-sm font-semibold text-destructive">
      {error}
    </p>
  ) : null;
}

function ChoiceGroup({
  legend,
  error,
  children,
}: {
  legend: string;
  error?: string;
  children: (describedBy: string | undefined) => ReactNode;
}) {
  const errorId = useId();
  return (
    <fieldset className="flex flex-col gap-2" aria-invalid={Boolean(error) || undefined} aria-describedby={error ? errorId : undefined}>
      <legend className="mb-2 font-semibold">{legend}</legend>
      {children(error ? errorId : undefined)}
      <FieldError id={errorId} error={error} />
    </fieldset>
  );
}

function Choice({ type, name, value, label, checked }: { type: "radio" | "checkbox"; name: string; value: string; label: string; checked: boolean }) {
  const id = useId();
  return (
    <div className="flex items-center gap-3">
      <input id={id} type={type} name={name} value={value} defaultChecked={checked} className="size-5 accent-primary" />
      <label htmlFor={id}>{label}</label>
    </div>
  );
}

function SingleChoice({
  name,
  legend,
  options,
  state,
}: {
  name: Exclude<OnboardingField, "conditions" | "acceptDisclaimer" | "acceptPrivacy">;
  legend: string;
  options: readonly Option<string>[];
  state: OnboardingState;
}) {
  return (
    <ChoiceGroup legend={legend} error={state.errors?.[name]}>
      {() =>
        options.map((option) => (
          <Choice key={option.value} type="radio" name={name} value={option.value} label={option.label} checked={state.values?.[name] === option.value} />
        ))
      }
    </ChoiceGroup>
  );
}

function Acceptance({ name, state, children }: { name: "acceptDisclaimer" | "acceptPrivacy"; state: OnboardingState; children: ReactNode }) {
  const id = useId();
  const errorId = useId();
  const error = state.errors?.[name];
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-start gap-3">
        <input
          id={id}
          type="checkbox"
          name={name}
          defaultChecked={state.values?.[name] === "on"}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error ? errorId : undefined}
          className="mt-0.5 size-5 shrink-0 accent-primary"
        />
        <label htmlFor={id}>{children}</label>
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
    <form onSubmit={submit} className="flex flex-col gap-6">
      <SingleChoice name="goal" legend="Objetivo" options={GOALS} state={state} />
      <SingleChoice name="environment" legend="Dónde entrenas" options={ENVIRONMENTS} state={state} />
      <SingleChoice name="level" legend="Nivel" options={LEVELS} state={state} />
      <SingleChoice name="postpartumStatus" legend="Posparto" options={POSTPARTUM_STATUSES} state={state} />
      <ChoiceGroup legend="Molestias o condiciones (opcional)" error={state.errors?.conditions}>
        {() =>
          CONDITIONS.map((condition) => (
            <Choice
              key={condition}
              type="checkbox"
              name="conditions"
              value={condition}
              label={condition}
              checked={state.values?.conditions.includes(condition) ?? false}
            />
          ))
        }
      </ChoiceGroup>

      <section className="flex flex-col gap-3 rounded-xl border-2 border-border p-4">
        <h2 className="text-lg font-bold">Deslinde de salud</h2>
        {disclaimer}
      </section>
      <Acceptance name="acceptDisclaimer" state={state}>
        Leí y acepto el deslinde de salud.
      </Acceptance>
      <Acceptance name="acceptPrivacy" state={state}>
        Leí y acepto el{" "}
        <Link href="/aviso-de-privacidad" target="_blank" className="font-semibold text-brand-dark underline underline-offset-4">
          aviso de privacidad
        </Link>
        , incluido el tratamiento de mis datos de salud.
      </Acceptance>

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
