"use client";

import Link from "next/link";
import { useActionState } from "react";

import { CheckInFields, initialValues } from "@/features/check-ins/ui/check-in-form";
import type { Position } from "@/features/workout-session/domain/today";
import { Button, buttonVariants } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

import { advanceAction, type NextWeekFormState } from "./next-week-actions";

const INITIAL: NextWeekFormState = { errors: {}, message: null };

function dayList(days: number[]): string {
  const names = days.map((day) => `día ${day}`);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} y ${names.at(-1)}` : names[0]!;
}

// odd/tasks/e21-week-by-completion.md S5, S6: the days she left undone with an optional reason for her
// coach, then the week's check-in (skippable), then the move.
// `finishing` (odd/tasks/e27-strength-launch.md S7): the last week of what she bought in a program sold by
// progress; the same step closes it, so the buttons say "terminar".
export function NextWeekForm({
  from,
  missingDays,
  askCheckIn,
  monthly,
  finishing = false,
}: {
  from: Position;
  missingDays: number[];
  askCheckIn: boolean;
  monthly: boolean;
  finishing?: boolean;
}) {
  const [state, action, pending] = useActionState(advanceAction, INITIAL);
  const values = state.values ?? initialValues(null);

  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="fromBlock" value={from.blockPosition} />
      <input type="hidden" name="fromWeek" value={from.weekInBlock} />
      <input type="hidden" name="checkIn" value={askCheckIn ? "1" : "0"} />

      {missingDays.length > 0 ? (
        <Card>
          <CardContent className="flex flex-col gap-3">
            <p className="font-semibold">
              {missingDays.length === 1 ? "Te faltó el " : `Te faltaron ${missingDays.length} días: `}
              {dayList(missingDays)}.
            </p>
            <label htmlFor="reason" className="font-display text-base font-bold">
              ¿Tuviste algún problema? Cuéntale a tu coach <span className="font-normal text-muted-foreground">(opcional)</span>
            </label>
            <textarea
              id="reason"
              name="reason"
              rows={3}
              maxLength={1000}
              defaultValue={state.reason ?? ""}
              className="w-full rounded-lg border border-input bg-card px-3.5 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25"
            />
          </CardContent>
        </Card>
      ) : null}

      {askCheckIn ? (
        <section className="flex flex-col gap-3" aria-labelledby="next-week-check-in">
          <h2 id="next-week-check-in" className="font-display text-lg font-bold">
            {monthly ? "Check-in y cierre del mes" : "Check-in de la semana"}
          </h2>
          <CheckInFields values={values} errors={state.errors} />
        </section>
      ) : null}

      {state.message ? (
        <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm font-semibold text-destructive">
          {state.message}
        </p>
      ) : null}

      <div className="flex flex-col gap-3">
        <Button type="submit" name="intent" value="advance" size="lg" className="w-full" disabled={pending}>
          {pending ? "Guardando…" : askCheckIn ? (finishing ? "Guardar check-in y terminar" : "Guardar check-in y pasar") : finishing ? "Terminar" : "Pasar a la siguiente semana"}
        </Button>
        {askCheckIn ? (
          <Button type="submit" name="intent" value="skip" size="lg" variant="secondary" className="w-full" disabled={pending}>
            {finishing ? "Terminar sin check-in" : "Pasar sin check-in"}
          </Button>
        ) : null}
        <Link href="/app" className={buttonVariants({ variant: "ghost", className: "w-full" })}>
          Volver a Hoy
        </Link>
      </div>
    </form>
  );
}
