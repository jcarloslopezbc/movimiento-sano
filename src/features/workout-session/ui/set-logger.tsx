"use client";

import { useRef, useState, useTransition } from "react";

import type { SetGroup } from "@/features/program/domain/day-exercise";
import { Button } from "@/shared/ui/primitives/button";
import { Input } from "@/shared/ui/primitives/input";

import { type PlannedSet, planSets } from "../domain/plan-sets";
import type { LoggedSet, SetValues } from "../domain/workout";
import { finishSessionAction, saveSetAction } from "./workout-actions";

// Set logging on the Today screen (odd/tasks/e5-workout-session.md S3): one row per planned set,
// prefilled with the sets she already saved or, failing that, her latest values of the exercise.

function text(value: number | null | undefined): string {
  return value === null || value === undefined ? "" : String(value);
}

function parse(raw: string): number | null {
  const value = raw.trim().replace(",", ".");
  if (value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

type Props = { dayId: string; sessionClientId: string; dayExerciseId: string; scheme: readonly SetGroup[]; logged: LoggedSet[]; prefill: SetValues | null };

export function SetRows({ dayId, sessionClientId, dayExerciseId, scheme, logged, prefill }: Props) {
  const rows = planSets(scheme);
  if (rows.length === 0) return null;
  return (
    <div className="flex flex-col gap-3">
      {rows.map((row) => (
        <SetRow
          key={row.setIndex}
          row={row}
          dayId={dayId}
          sessionClientId={sessionClientId}
          dayExerciseId={dayExerciseId}
          logged={logged.find((set) => set.setIndex === row.setIndex) ?? null}
          prefill={prefill}
        />
      ))}
    </div>
  );
}

function SetRow({ row, dayId, sessionClientId, dayExerciseId, logged, prefill }: { row: PlannedSet; dayId: string; sessionClientId: string; dayExerciseId: string; logged: LoggedSet | null; prefill: SetValues | null }) {
  const timed = row.unit !== "reps";
  const source = logged ?? prefill;
  const [weight, setWeight] = useState(row.unit === "minutes" ? "" : text(source?.weightKg));
  const [amount, setAmount] = useState(text(timed ? source?.durationS : source?.reps));
  const [rpe, setRpe] = useState(text(logged?.rpe));
  const [saved, setSaved] = useState(logged !== null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // Stable per row: a re-save of the same set updates the same row (and a retry never duplicates).
  const clientId = useRef<string | null>(logged?.clientId ?? null);

  function edit(update: (value: string) => void) {
    return (event: React.ChangeEvent<HTMLInputElement>) => {
      update(event.target.value);
      setSaved(false);
      setMessage(null);
    };
  }

  function save() {
    const values: SetValues = {
      weightKg: row.unit === "minutes" ? null : parse(weight),
      reps: timed ? null : parse(amount),
      durationS: timed ? parse(amount) : null,
      rpe: parse(rpe),
    };
    if (Object.values(values).some((value) => Number.isNaN(value))) {
      setMessage("Revisa los números de la serie.");
      return;
    }
    clientId.current ??= crypto.randomUUID();
    const id = clientId.current;
    startTransition(async () => {
      const outcome = await saveSetAction({ dayId, sessionClientId, dayExerciseId, setIndex: row.setIndex, clientId: id, values });
      if (outcome.status === "saved") {
        setSaved(true);
        setMessage(null);
      } else {
        setMessage(outcome.message);
      }
    });
  }

  const amountLabel = timed ? "Segundos" : "Repeticiones";
  const targetHint = row.target ? `Meta ${row.target}${timed ? " s" : ""}` : undefined;
  return (
    <div role="group" aria-label={`Serie ${row.setIndex}`} className="flex flex-col gap-2 rounded-lg bg-muted/50 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-bold">Serie {row.setIndex}</span>
        {targetHint ? <span className="text-sm text-muted-foreground">{targetHint}</span> : null}
        {saved ? <span className="text-sm font-semibold text-brand-dark">Guardada</span> : null}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        {row.unit === "minutes" ? null : (
          <label className="flex w-24 flex-col gap-1 text-xs font-semibold">
            Peso (kg)
            <Input type="text" inputMode="decimal" value={weight} onChange={edit(setWeight)} />
          </label>
        )}
        <label className="flex w-24 flex-col gap-1 text-xs font-semibold">
          {amountLabel}
          <Input type="text" inputMode="numeric" value={amount} placeholder={row.unit === "minutes" ? (row.target ?? undefined) : undefined} onChange={edit(setAmount)} />
        </label>
        <label className="flex w-20 flex-col gap-1 text-xs font-semibold">
          RPE
          <Input type="text" inputMode="decimal" value={rpe} onChange={edit(setRpe)} />
        </label>
        <Button type="button" size="sm" variant={saved ? "outline" : "default"} disabled={pending} onClick={save}>
          Guardar serie
        </Button>
      </div>
      {message ? (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      ) : null}
    </div>
  );
}

export function FinishButton({ dayId, sessionClientId }: { dayId: string; sessionClientId: string }) {
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        size="lg"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const outcome = await finishSessionAction({ dayId, sessionClientId });
            setMessage(outcome.status === "error" ? outcome.message : null);
          })
        }
      >
        Terminar entrenamiento
      </Button>
      {message ? (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      ) : null}
    </div>
  );
}
