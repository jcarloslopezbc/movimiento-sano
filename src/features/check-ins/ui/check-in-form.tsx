"use client";

import { useActionState, useState } from "react";

import { Button } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

import { type CheckInErrors, type CheckInInput, PAIN_ZONES } from "../domain/check-in";
import { type CheckInFormState, type SubmittedCheckIn, saveCheckInAction } from "./check-in-actions";

// The check-in form, after the Stitch screen "Check-in Semanal" (odd/tasks/e7-check-ins.md S3):
// fatigue 1-10, progress yes/no, pain yes/no with the zones, optional notes.

const FATIGUE_LABELS: Record<number, string> = { 1: "Muy ligera", 5: "Moderada", 10: "Agotada" };
const CHOICE = "inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg border-2 border-border bg-background px-3.5 text-sm font-bold has-[:checked]:border-primary has-[:checked]:bg-secondary has-[:checked]:text-secondary-foreground has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50";
const INITIAL: CheckInFormState = { errors: {}, message: null };

function yesNo(value: boolean | undefined): "yes" | "no" | undefined {
  return value === undefined ? undefined : value ? "yes" : "no";
}

// Her last submitted answers win over the saved check-in, so an error never wipes what she chose.
export function initialValues(existing: CheckInInput | null): SubmittedCheckIn {
  return {
    fatigue: existing ? String(existing.fatigue) : "",
    progressed: yesNo(existing?.progressed) ?? "",
    pain: yesNo(existing?.pain) ?? "",
    painZones: existing ? [...existing.painZones] : [],
    notes: existing?.notes ?? "",
  };
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} role="alert" className="text-sm font-semibold text-destructive">
      {message}
    </p>
  ) : null;
}

function YesNo({ name, legend, defaultValue, error }: { name: string; legend: string; defaultValue: string; error?: string }) {
  return (
    <fieldset className="flex flex-col gap-2" aria-describedby={error ? `${name}-error` : undefined}>
      <legend className="font-display text-base font-bold">{legend}</legend>
      <div className="flex gap-2">
        {([["yes", "Sí"], ["no", "No"]] as const).map(([value, label]) => (
          <label key={value} className={`${CHOICE} flex-1`}>
            <input type="radio" name={name} value={value} defaultChecked={defaultValue === value} className="sr-only" />
            {label}
          </label>
        ))}
      </div>
      <FieldError id={`${name}-error`} message={error} />
    </fieldset>
  );
}

// The check-in questions (fatigue, progress, pain and zones, notes), shared by the check-in screen and
// the next-week screen (odd/tasks/e21-week-by-completion.md S6).
export function CheckInFields({ values, errors }: { values: SubmittedCheckIn; errors: CheckInErrors }) {
  const [pain, setPain] = useState<boolean | undefined>(values.pain === "" ? undefined : values.pain === "yes");
  return (
    <Card>
      <CardContent className="flex flex-col gap-5">
        <fieldset className="flex flex-col gap-2" aria-describedby={errors.fatigue ? "fatigue-error" : undefined}>
          <legend className="font-display text-base font-bold">¿Qué tan cansada terminaste la semana?</legend>
          <div className="grid grid-cols-5 gap-2">
            {Array.from({ length: 10 }, (_, index) => index + 1).map((level) => (
              <label key={level} className={CHOICE}>
                <input type="radio" name="fatigue" value={level} defaultChecked={values.fatigue === String(level)} className="sr-only" />
                {level}
              </label>
            ))}
          </div>
          <p className="flex justify-between text-xs text-muted-foreground">
            <span>1 · {FATIGUE_LABELS[1]}</span>
            <span>5 · {FATIGUE_LABELS[5]}</span>
            <span>10 · {FATIGUE_LABELS[10]}</span>
          </p>
          <FieldError id="fatigue-error" message={errors.fatigue} />
        </fieldset>

        <YesNo name="progressed" legend="¿Sentiste progreso esta semana?" defaultValue={values.progressed} error={errors.progressed} />

        <fieldset className="flex flex-col gap-2" aria-describedby={errors.pain ? "pain-error" : undefined}>
          <legend className="font-display text-base font-bold">¿Tuviste dolor o molestias?</legend>
          <div className="flex gap-2">
            {([["yes", "Sí"], ["no", "No"]] as const).map(([value, label]) => (
              <label key={value} className={`${CHOICE} flex-1`}>
                <input type="radio" name="pain" value={value} defaultChecked={values.pain === value} onChange={() => setPain(value === "yes")} className="sr-only" />
                {label}
              </label>
            ))}
          </div>
          <FieldError id="pain-error" message={errors.pain} />
        </fieldset>

        {pain ? (
          <fieldset className="flex flex-col gap-2" aria-describedby={errors.painZones ? "painZones-error" : undefined}>
            <legend className="font-display text-base font-bold">¿En qué zonas?</legend>
            <div className="flex flex-wrap gap-2">
              {PAIN_ZONES.map((zone) => (
                <label key={zone} className={CHOICE}>
                  <input type="checkbox" name="painZones" value={zone} defaultChecked={values.painZones.includes(zone)} className="sr-only" />
                  {zone}
                </label>
              ))}
            </div>
            <FieldError id="painZones-error" message={errors.painZones} />
          </fieldset>
        ) : null}

        <div className="flex flex-col gap-2">
          <label htmlFor="notes" className="font-display text-base font-bold">
            Notas para tu coach <span className="font-normal text-muted-foreground">(opcional)</span>
          </label>
          <textarea
            id="notes"
            name="notes"
            rows={4}
            maxLength={2000}
            defaultValue={values.notes}
            aria-describedby={errors.notes ? "notes-error" : undefined}
            className="w-full rounded-lg border border-input bg-card px-3.5 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <FieldError id="notes-error" message={errors.notes} />
        </div>
      </CardContent>
    </Card>
  );
}

export function CheckInForm({ existing, monthly }: { existing: CheckInInput | null; monthly: boolean }) {
  const [state, action, pending] = useActionState(saveCheckInAction, INITIAL);
  const { errors } = state;
  const values = state.values ?? initialValues(existing);

  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <CheckInFields values={values} errors={errors} />

      {state.message ? (
        <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm font-semibold text-destructive">
          {state.message}
        </p>
      ) : null}
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? "Guardando…" : existing ? "Actualizar check-in" : monthly ? "Guardar cierre del mes" : "Guardar check-in"}
      </Button>
    </form>
  );
}
