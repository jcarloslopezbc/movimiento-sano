import Link from "next/link";

import { buttonVariants } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

import { finishedTitle } from "../domain/finished";
import type { FinishedProgram } from "../domain/workout";

// She finished what she bought in a program sold by progress (odd/tasks/e27-strength-launch.md S7):
// the program stays open to read, nothing new is logged. If blocks are left to buy, the next one reopens logging.
export function FinishedCard({ finished, programTitle }: { finished: FinishedProgram; programTitle: string }) {
  return (
    <Card className="border-2 border-primary">
      <CardContent className="flex flex-col gap-3">
        <h2 className="font-display text-xl font-bold">{finishedTitle(finished, programTitle)}.</h2>
        <p className="text-muted-foreground">Puedes consultar tus rutinas y tu progreso.</p>
        <Link href="/app/progreso" className={buttonVariants({ size: "lg", variant: "secondary", className: "w-full" })}>
          Ver mi progreso
        </Link>
        {finished.canBuyMore ? (
          <Link href="/app/compra" className={buttonVariants({ size: "lg", className: "w-full" })}>
            Comprar el siguiente bloque
          </Link>
        ) : null}
      </CardContent>
    </Card>
  );
}
