"use client";

import { NotebookPenIcon } from "lucide-react";
import { useActionState } from "react";

import { Button } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

import { DIARY_TEXT_MAX, type SessionDiaryRecord } from "../domain/session-diary";
import { type DiaryFormState, saveDiaryAction } from "./diary-actions";

// Post-session diary (odd/tasks/e14-wix-parity.md S3), after the coach's "bitácora": how she felt,
// what to improve and the session RPE. Shown once the day is completed.

const CHOICE = "inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg border-2 border-border bg-background px-3.5 text-sm font-bold has-[:checked]:border-primary has-[:checked]:bg-secondary has-[:checked]:text-secondary-foreground has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50";
const FIELD = "w-full rounded-lg border border-input bg-card px-3.5 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
const INITIAL: DiaryFormState = { status: "idle", message: null };

export function DiaryForm({ diary }: { diary: SessionDiaryRecord }) {
  const [state, action, pending] = useActionState(saveDiaryAction, INITIAL);
  return (
    <Card>
      <CardContent>
        <form action={action} className="flex flex-col gap-5" aria-label="Diario de la sesión">
          <input type="hidden" name="sessionId" value={diary.sessionId} />
          <div className="flex items-center gap-2.5">
            <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
              <NotebookPenIcon aria-hidden="true" className="size-4.5" />
            </span>
            <div>
              <h2 className="text-xl">Diario de la sesión</h2>
              <p className="text-sm text-muted-foreground">Tu coach lo lee para ajustar tu entrenamiento.</p>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor="feeling" className="font-display text-base font-bold">
              ¿Cómo te sentiste?
            </label>
            <textarea id="feeling" name="feeling" rows={3} maxLength={DIARY_TEXT_MAX} defaultValue={diary.feeling ?? ""} className={FIELD} />
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor="toImprove" className="font-display text-base font-bold">
              ¿En qué tienes que mejorar?
            </label>
            <textarea id="toImprove" name="toImprove" rows={3} maxLength={DIARY_TEXT_MAX} defaultValue={diary.toImprove ?? ""} className={FIELD} />
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className="font-display text-base font-bold">RPE de la sesión</legend>
            <div className="grid grid-cols-5 gap-2">
              {Array.from({ length: 10 }, (_, index) => index + 1).map((level) => (
                <label key={level} className={CHOICE}>
                  <input type="radio" name="rpe" value={level} defaultChecked={diary.rpe === level} className="sr-only" />
                  {level}
                </label>
              ))}
            </div>
            <p className="flex justify-between text-xs text-muted-foreground">
              <span>1 · Muy ligero</span>
              <span>10 · Esfuerzo máximo</span>
            </p>
          </fieldset>

          {state.message ? (
            <p role={state.status === "error" ? "alert" : "status"} className={state.status === "error" ? "text-sm font-semibold text-destructive" : "text-sm font-semibold text-success-foreground"}>
              {state.message}
            </p>
          ) : null}
          <Button type="submit" size="lg" className="w-full" disabled={pending}>
            Guardar diario
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
