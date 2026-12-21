"use client";

import { CircleCheckIcon, NotebookPenIcon } from "lucide-react";
import { useActionState, useState } from "react";

import { Button } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

import { DIARY_TEXT_MAX, isDiaryFilled, type SessionDiary, type SessionDiaryRecord } from "../domain/session-diary";
import { type DiaryFormState, saveDiaryAction } from "./diary-actions";

// The close of a completed session (odd/tasks/e14-wix-parity.md S3): the "completed" notice and the
// post-session diary, after the coach's "bitácora" (how she felt, what to improve, the session RPE).
// Until she writes it the form stays open and says it is missing; once saved it folds into a summary
// of what she wrote, with a button to edit it.

const CHOICE = "inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg border-2 border-border bg-background px-3.5 text-sm font-bold has-[:checked]:border-primary has-[:checked]:bg-secondary has-[:checked]:text-secondary-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/25";
const FIELD = "w-full rounded-lg border border-input bg-card px-3.5 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25";
const INITIAL: DiaryFormState = { status: "idle", message: null };

// `readOnly`: her program is finished (odd/tasks/e27-strength-launch.md S7), the diary is only read.
export function SessionCloseCard({ diary, readOnly = false }: { diary: SessionDiaryRecord; readOnly?: boolean }) {
  const [editing, setEditing] = useState(() => !readOnly && !isDiaryFilled(diary));
  const [state, action, pending] = useActionState(async (previous: DiaryFormState, form: FormData) => {
    const next = await saveDiaryAction(previous, form);
    if (next.status === "saved") setEditing(false);
    return next;
  }, INITIAL);
  const current: SessionDiary = state.status === "saved" ? state.diary : diary;
  const filled = isDiaryFilled(current);

  return (
    <Card>
      <CardContent className="flex flex-col gap-5">
        <p className="rounded-xl bg-success p-3 text-sm font-semibold text-success-foreground">Completado. ¡Buen trabajo!</p>
        {editing ? (
          <form action={action} className="flex flex-col gap-5" aria-label="Diario de la sesión">
            <input type="hidden" name="sessionId" value={diary.sessionId} />
            <div className="flex items-center gap-2.5">
              <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
                <NotebookPenIcon aria-hidden="true" className="size-4.5" />
              </span>
              <div>
                <h2 className="text-xl">Diario de la sesión</h2>
                <p className="text-sm text-muted-foreground">{filled ? "Tu coach puede leerlo." : "Te falta tu diario. Tu coach puede leerlo."}</p>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <label htmlFor="feeling" className="font-display text-base font-bold">
                ¿Cómo te sentiste?
              </label>
              <textarea id="feeling" name="feeling" rows={3} maxLength={DIARY_TEXT_MAX} defaultValue={current.feeling ?? ""} className={FIELD} />
            </div>

            <div className="flex flex-col gap-2">
              <label htmlFor="toImprove" className="font-display text-base font-bold">
                ¿En qué tienes que mejorar?
              </label>
              <textarea id="toImprove" name="toImprove" rows={3} maxLength={DIARY_TEXT_MAX} defaultValue={current.toImprove ?? ""} className={FIELD} />
            </div>

            <fieldset className="flex flex-col gap-2">
              <legend className="font-display text-base font-bold">RPE de la sesión</legend>
              <div className="grid grid-cols-5 gap-2">
                {Array.from({ length: 10 }, (_, index) => index + 1).map((level) => (
                  <label key={level} className={CHOICE}>
                    <input type="radio" name="rpe" value={level} defaultChecked={current.rpe === level} className="sr-only" />
                    {level}
                  </label>
                ))}
              </div>
              <p className="flex justify-between text-xs text-muted-foreground">
                <span>1 · Muy ligero</span>
                <span>10 · Esfuerzo máximo</span>
              </p>
            </fieldset>

            {state.status === "error" ? (
              <p role="alert" className="text-sm font-semibold text-destructive">
                {state.message}
              </p>
            ) : null}
            <div className="flex flex-col gap-2">
              <Button type="submit" size="lg" className="w-full" disabled={pending}>
                Guardar diario
              </Button>
              {filled ? (
                <Button type="button" variant="ghost" size="lg" className="w-full" onClick={() => setEditing(false)}>
                  Cancelar
                </Button>
              ) : null}
            </div>
          </form>
        ) : (
          <section aria-label="Diario de la sesión" className="flex flex-col gap-4">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-success text-success-foreground">
                <CircleCheckIcon aria-hidden="true" className="size-4.5" />
              </span>
              <div>
                <h2 className="text-xl">Diario de la sesión</h2>
                <p role="status" className="text-sm text-muted-foreground">
                  Diario guardado. Tu coach puede leerlo.
                </p>
              </div>
            </div>
            <dl className="flex flex-col gap-3 text-sm">
              {current.rpe !== null ? <Answer label="RPE de la sesión">{current.rpe} de 10</Answer> : null}
              {current.feeling !== null ? <Answer label="¿Cómo te sentiste?">{current.feeling}</Answer> : null}
              {current.toImprove !== null ? <Answer label="¿En qué tienes que mejorar?">{current.toImprove}</Answer> : null}
            </dl>
            {readOnly ? null : (
              <Button type="button" variant="outline" size="lg" className="w-full" onClick={() => setEditing(true)}>
                Editar diario
              </Button>
            )}
          </section>
        )}
      </CardContent>
    </Card>
  );
}

function Answer({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="font-display font-bold">{label}</dt>
      <dd className="line-clamp-3 whitespace-pre-line text-muted-foreground">{children}</dd>
    </div>
  );
}
