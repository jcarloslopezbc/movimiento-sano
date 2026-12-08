import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { loadHabitsPage } from "@/features/habits/ui/habit-admin-data";
import { AddHabitForm, HabitForm } from "@/features/habits/ui/habit-admin-forms";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = { title: "Hábitos" };

// The weekly habits students check (odd/tasks/e14-wix-parity.md S4). Rendered only after the staff
// check inside loadHabitsPage().
async function Habits() {
  await connection();
  const habits = await loadHabitsPage();
  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl">Hábitos</h1>
        <p className="text-muted-foreground">Los hábitos que tus alumnas marcan cada día en su semana. Oculta un hábito en lugar de borrarlo para conservar lo que ya marcaron.</p>
      </header>
      <ol aria-label="Hábitos" className="flex flex-col gap-3">
        {habits.map((habit) => (
          <li key={habit.id}>
            <Card>
              <CardContent>
                <HabitForm habit={habit} />
              </CardContent>
            </Card>
          </li>
        ))}
      </ol>
      <Card>
        <CardContent>
          <AddHabitForm />
        </CardContent>
      </Card>
    </>
  );
}

export default function HabitsPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10">
      <Suspense>
        <Habits />
      </Suspense>
    </main>
  );
}
