import Link from "next/link";

import { buttonVariants } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const NEXT_WEEK_PATH = "/app/siguiente-semana";

// The "next week" button on Today (odd/tasks/e21-week-by-completion.md S3): the week never moves by
// itself. Once every day is completed it leads the screen; before that it stays available, quieter.
// `reminder`: what the next step still asks of her (this week's check-in), shown above the button.
export function NextWeekCard({ weekDone, reminder }: { weekDone: boolean; reminder?: React.ReactNode }) {
  if (weekDone) {
    return (
      <Card className="border-2 border-primary">
        <CardContent className="flex flex-col gap-3">
          <h2 className="font-display text-xl font-bold">¡Semana completada!</h2>
          <p className="text-muted-foreground">Cuando estés lista, pasa a tu siguiente semana.</p>
          {reminder}
          <Link href={NEXT_WEEK_PATH} className={buttonVariants({ size: "lg", className: "w-full" })}>
            Pasar a la siguiente semana
          </Link>
        </CardContent>
      </Card>
    );
  }
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <p className="text-sm text-muted-foreground">¿Quieres avanzar aunque te falten días?</p>
      <Link href={NEXT_WEEK_PATH} className={buttonVariants({ size: "lg", variant: "secondary", className: "w-full" })}>
        Pasar a la siguiente semana
      </Link>
    </div>
  );
}

// Every day of the week, in any version, has a completed session.
export function isWeekDone(days: { dayIndex: number }[], completedDays: number[]): boolean {
  return days.length > 0 && days.every((day) => completedDays.includes(day.dayIndex));
}
