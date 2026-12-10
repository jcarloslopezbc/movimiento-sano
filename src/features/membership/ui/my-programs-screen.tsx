import Link from "next/link";
import { connection } from "next/server";

import { requireOnboarded } from "@/features/onboarding/ui/require-onboarded";
import { buttonVariants } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

import { loadMembershipPrograms } from "./my-programs-data";
import { ProgramChoiceList } from "./program-choice-list";

// "Mis programas" (odd/tasks/e18-membership.md S5, S8): the programs her current membership includes, to
// start or continue. Per-request content: her memberships and enrollments.
export async function MyProgramsScreen() {
  await connection();
  await requireOnboarded();
  const programs = await loadMembershipPrograms();

  if (programs.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col gap-3 text-center">
          <h2 className="text-2xl">Aún no tienes una membresía vigente</h2>
          <p className="text-muted-foreground">Con una membresía puedes empezar los programas que incluye.</p>
          <Link href="/app/compra" className={buttonVariants({ size: "lg" })}>
            Ver membresías
          </Link>
        </CardContent>
      </Card>
    );
  }

  return <ProgramChoiceList programs={programs} />;
}
