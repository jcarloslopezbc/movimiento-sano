"use client";

import { SproutIcon } from "lucide-react";
import { useState, useTransition } from "react";

import { Card, CardContent } from "@/shared/ui/primitives/card";

import type { HabitWeek } from "../application/habits";
import { toggleHabitAction } from "./habit-actions";

// Weekly habits (odd/tasks/e14-wix-parity.md S4), after the bitácora grid "HÁBITOS QUE SUMAN":
// one row per habit, one box per day Monday to Sunday; days that have not come are disabled.

const DAY_NAMES: Record<number, string> = { 0: "lunes", 1: "martes", 2: "miércoles", 3: "jueves", 4: "viernes", 5: "sábado", 6: "domingo" };

export function HabitWeekCard({ week }: { week: HabitWeek }) {
  const [checked, setChecked] = useState(() => new Set(week.habits.flatMap((habit) => habit.checked.map((day) => `${habit.id}:${day}`))));
  const [message, setMessage] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function toggle(habitId: string, day: string, next: boolean) {
    const key = `${habitId}:${day}`;
    const apply = (value: boolean) =>
      setChecked((current) => {
        const copy = new Set(current);
        if (value) copy.add(key);
        else copy.delete(key);
        return copy;
      });
    apply(next);
    startTransition(async () => {
      const outcome = await toggleHabitAction({ habitId, day, checked: next });
      if (outcome.status === "error") {
        apply(!next);
        setMessage(outcome.message);
      } else setMessage(null);
    });
  }

  if (week.habits.length === 0) return null;
  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
            <SproutIcon aria-hidden="true" className="size-4.5" />
          </span>
          <div>
            <h2 className="text-xl">Hábitos de la semana</h2>
            <p className="text-sm text-muted-foreground">Somos lo que hacemos repetidamente.</p>
          </div>
        </div>
        <div className="-mx-1 overflow-x-auto">
          <table className="w-full border-separate border-spacing-1 text-sm">
            <caption className="sr-only">Hábitos de la semana</caption>
            <thead>
              <tr>
                <th scope="col" className="text-left font-semibold">
                  <span className="sr-only">Hábito</span>
                </th>
                {week.days.map((day, index) => (
                  <th key={day.date} scope="col" className={day.today ? "font-bold text-primary" : "font-semibold text-muted-foreground"}>
                    <abbr title={DAY_NAMES[index]} className="no-underline">
                      {day.label}
                    </abbr>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {week.habits.map((habit) => (
                <tr key={habit.id}>
                  <th scope="row" className="min-w-32 pr-2 text-left font-medium">
                    {habit.title}
                  </th>
                  {week.days.map((day, index) => {
                    const key = `${habit.id}:${day.date}`;
                    return (
                      <td key={day.date} className="text-center">
                        <input
                          type="checkbox"
                          aria-label={`${habit.title}, ${DAY_NAMES[index]}`}
                          checked={checked.has(key)}
                          disabled={!day.open || week.readOnly}
                          onChange={(event) => toggle(habit.id, day.date, event.target.checked)}
                          className="size-6 cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-40"
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {week.readOnly ? <p className="text-sm text-muted-foreground">Terminaste tu programa: tus hábitos quedan solo para consulta.</p> : null}
        {message ? (
          <p role="alert" className="text-sm font-semibold text-destructive">
            {message}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
