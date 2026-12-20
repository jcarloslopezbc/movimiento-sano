"use client";

import { CheckIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { cn } from "cn";

import type { SetGroup } from "@/features/program/domain/day-exercise";
import { Button } from "@/shared/ui/primitives/button";
import { Input } from "@/shared/ui/primitives/input";

import { type PlannedSet, planSets } from "../domain/plan-sets";
import type { LoggedSet, SetValues } from "../domain/workout";
import { useOfflineSync } from "./offline-sync";
import { useStartRest } from "./rest-timer";
import { setKey } from "./session-layout";
import { useMarkSet } from "./session-progress";
import { unsavedSets } from "./unsaved-sets";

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

type Props = {
  dayId: string;
  sessionClientId: string;
  dayExerciseId: string;
  scheme: readonly SetGroup[];
  logged: LoggedSet[];
  prefill: SetValues | null;
  // Rest after each set of this exercise (in a superset, the rest after this row); null: no timer.
  restSeconds: number | null;
};

// Serie | Meta | kg | Reps or seconds | RPE | save: every input and the save button are 44px tall.
const GRID = "grid grid-cols-[2rem_3rem_minmax(0,1fr)_minmax(0,1fr)_3rem_2.75rem] items-center gap-1";

function amountHeader(rows: readonly PlannedSet[]): string {
  if (rows.every((row) => row.unit === "reps")) return "Reps";
  if (rows.every((row) => row.unit !== "reps")) return "Seg";
  return "Cant.";
}

export function SetRows({ dayId, sessionClientId, dayExerciseId, scheme, logged, prefill, restSeconds }: Props) {
  const rows = planSets(scheme);
  if (rows.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <div aria-hidden="true" className={cn(GRID, "px-0.5 text-center font-display text-xs font-semibold text-muted-foreground")}>
        <span>Serie</span>
        <span>Meta</span>
        <span>kg</span>
        <span>{amountHeader(rows)}</span>
        <span>RPE</span>
        <span>Listo</span>
      </div>
      {rows.map((row) => (
        <SetRow
          key={row.setIndex}
          row={row}
          dayId={dayId}
          sessionClientId={sessionClientId}
          dayExerciseId={dayExerciseId}
          logged={logged.find((set) => set.setIndex === row.setIndex) ?? null}
          prefill={prefill}
          restSeconds={restSeconds}
        />
      ))}
    </div>
  );
}

function SetRow({ row, dayId, sessionClientId, dayExerciseId, logged, prefill, restSeconds }: Omit<Props, "scheme" | "logged"> & { row: PlannedSet; logged: LoggedSet | null }) {
  const timed = row.unit !== "reps";
  const source = logged ?? prefill;
  const [weight, setWeight] = useState(row.unit === "minutes" ? "" : text(source?.weightKg));
  const [amount, setAmount] = useState(text(timed ? source?.durationS : source?.reps));
  const [rpe, setRpe] = useState(text(logged?.rpe));
  // Edited since it was last saved (or never saved): no status is shown until she saves it.
  const [edited, setEdited] = useState(logged === null);
  const [invalid, setInvalid] = useState(false);
  const [pending, startTransition] = useTransition();
  // Stable per row: a re-save of the same set updates the same row (and a retry never duplicates).
  const [clientId, setClientId] = useState<string | null>(logged?.clientId ?? null);
  // Typed into since the screen loaded: values from a later refresh never overwrite hers.
  const [touched, setTouched] = useState(false);
  const [seenLogged, setSeenLogged] = useState(logged);
  // A refresh brought this set from the server (sent from the phone's queue after the screen
  // loaded): adopt its client id, so saving it again updates that set instead of adding a second
  // row the database refuses; and show its values unless she already typed.
  if (logged !== seenLogged) {
    setSeenLogged(logged);
    if (logged && clientId === null) {
      setClientId(logged.clientId);
      if (!touched) {
        setWeight(row.unit === "minutes" ? "" : text(logged.weightKg));
        setAmount(text(timed ? logged.durationS : logged.reps));
        setRpe(text(logged.rpe));
        setEdited(false);
      }
    }
  }
  const sync = useOfflineSync();
  const markSet = useMarkSet();
  const startRest = useStartRest();
  const key = setKey(dayExerciseId, row.setIndex);

  // Sent, waiting on the phone (S5) or refused; the queue may settle it later, after a reconnect.
  const status = edited ? null : ((clientId ? sync.statuses[clientId] : undefined) ?? { state: "saved" as const });
  const saved = status?.state === "saved" || status?.state === "queued";
  const message = invalid ? "Revisa los números de la serie." : status?.state === "error" ? status.message : null;

  useEffect(() => markSet(key, saved), [markSet, key, saved]);

  // Typed and not saved yet: Today offline waits for it before reloading on reconnect.
  const unsaved = touched && edited;
  useEffect(() => {
    unsavedSets.mark(key, unsaved);
    return () => unsavedSets.mark(key, false);
  }, [key, unsaved]);

  function edit(update: (value: string) => void) {
    return (event: React.ChangeEvent<HTMLInputElement>) => {
      update(event.target.value);
      setTouched(true);
      setEdited(true);
      setInvalid(false);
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
      setInvalid(true);
      return;
    }
    const id = clientId ?? crypto.randomUUID();
    setClientId(id);
    startTransition(async () => {
      const outcome = await sync.saveSet({ dayId, sessionClientId, dayExerciseId, setIndex: row.setIndex, clientId: id, values });
      setEdited(false);
      if (outcome.state !== "error" && restSeconds) startRest(restSeconds);
    });
  }

  const amountLabel = timed ? "Segundos" : "Repeticiones";
  const cell = "h-11 px-1 text-center tabular-nums";
  return (
    <div role="group" aria-label={`Serie ${row.setIndex}`} className={cn("flex flex-col gap-1 rounded-lg p-0.5 transition-colors", saved && "bg-success/60")}>
      <div className={GRID}>
        <span className="text-center font-display text-sm font-bold tabular-nums">{row.setIndex}</span>
        {row.target ? (
          <span className="text-center text-sm text-muted-foreground tabular-nums">
            <span className="sr-only">Meta </span>
            {row.target}
            {timed ? " s" : ""}
          </span>
        ) : (
          <span className="text-center text-sm text-muted-foreground">
            <span className="sr-only">Meta </span>máx
          </span>
        )}
        {row.unit === "minutes" ? (
          <span aria-hidden="true" className="text-center text-muted-foreground">
            —
          </span>
        ) : (
          <Input type="text" inputMode="decimal" aria-label="Peso (kg)" value={weight} onChange={edit(setWeight)} className={cell} />
        )}
        <Input
          type="text"
          inputMode="numeric"
          aria-label={amountLabel}
          value={amount}
          placeholder={row.unit === "minutes" ? (row.target ?? undefined) : undefined}
          onChange={edit(setAmount)}
          className={cell}
        />
        <Input type="text" inputMode="decimal" aria-label="RPE" value={rpe} onChange={edit(setRpe)} className={cell} />
        <Button
          type="button"
          size="icon-touch"
          variant="outline"
          aria-label="Guardar serie"
          disabled={pending}
          onClick={save}
          className={cn(
            "rounded-full border-input text-muted-foreground hover:border-primary hover:text-primary",
            saved && "border-transparent bg-success-foreground text-white hover:bg-success-foreground hover:text-white"
          )}
        >
          <CheckIcon aria-hidden="true" />
        </Button>
      </div>
      <div aria-live="polite" className="px-1 empty:hidden">
        {status?.state === "saved" ? <p className="text-right text-xs font-semibold text-success-foreground">Guardada</p> : null}
        {status?.state === "queued" ? <p className="text-right text-xs font-semibold text-warning-foreground">Guardada en el teléfono</p> : null}
      </div>
      {message ? (
        <p role="alert" className="px-1 text-sm text-destructive">
          {message}
        </p>
      ) : null}
    </div>
  );
}

// Finishing offline is queued after her sets; the day shows as completed once it is sent.
// `completedHref`: the finished day, where its diary is asked (odd/tasks/e14-wix-parity.md S3).
export function FinishButton({ dayId, sessionClientId, completedHref }: { dayId: string; sessionClientId: string; completedHref: string }) {
  const router = useRouter();
  const sync = useOfflineSync();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const queued = sync.statuses[`finish:${sessionClientId}`]?.state === "queued";
  // The finish is queued on the phone before it is sent: only once the send is over and it is still
  // waiting is she offline, not while the server answers.
  const waitingOffline = queued && !pending;
  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        size="lg"
        className="w-full"
        disabled={pending || queued}
        onClick={() =>
          startTransition(async () => {
            const outcome = await sync.finish({ dayId, sessionClientId });
            setMessage(outcome.state === "error" ? outcome.message : null);
            if (outcome.state === "saved") router.push(completedHref);
          })
        }
      >
        Finalizar sesión
      </Button>
      {waitingOffline ? (
        <p role="status" className="text-sm font-semibold text-warning-foreground">
          Sin conexión: tu sesión se marcará como completada en cuanto vuelva la conexión.
        </p>
      ) : null}
      {message ? (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      ) : null}
    </div>
  );
}
