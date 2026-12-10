import Link from "next/link";

import { Card, CardContent } from "@/shared/ui/primitives/card";

import type { MembershipProgram } from "../domain/my-programs";
import { ProgramChoiceList } from "./program-choice-list";

// Today for a member who has not started a program yet: the programs of her membership, to start one
// right there instead of being offered a purchase.
export function StartProgramView({ programs }: { programs: MembershipProgram[] }) {
  return (
    <div className="flex flex-col gap-3">
      <Card>
        <CardContent className="flex flex-col gap-2 text-center">
          <h1 className="text-3xl">Empieza tu programa</h1>
          <p className="text-muted-foreground">
            Tu membresía incluye estos programas. Elige con cuál empezar: cada uno avanza desde el día que lo empiezas.
          </p>
          <Link href="/app/programas" className="font-semibold text-secondary-foreground underline-offset-4 hover:underline">
            Mis programas
          </Link>
        </CardContent>
      </Card>
      <ProgramChoiceList programs={programs} />
    </div>
  );
}
